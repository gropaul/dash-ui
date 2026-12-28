import {RelationData} from "@/model/relation";
import {duckDBTypeToValueType} from "@/model/value-type";
import {QueryResponse} from "@/model/query-response";
import {
    ConnectionStatus,
    DatabaseConnection,
} from "@/model/database-connection";
import {DatabaseConnectionType} from "@/state/connections/configs";
import {toast} from "sonner";
import {ERROR_MESSAGE_QUERY_ABORTED} from "@/platform/global-data";
import {AsyncQueue} from "@/platform/async-queue";
import {enqueueStatements} from "@/state/connections/utils";
import {QueryInput} from "@/state/connections/duckdb-wasm";

export interface DuckDBOverHttpConfig {
    name: string;
    url: string;
    useToken: boolean;

    // if authentication is token, these fields are required
    token?: string;

    [key: string]: string | number | boolean | undefined; // index signature
}

export class DuckDBOverHttp implements DatabaseConnection {

    id: string;
    type: DatabaseConnectionType;
    config: DuckDBOverHttpConfig;


    connectionStatus: ConnectionStatus = {state: 'disconnected', message: 'ConnectionState not initialised'};
    queue: AsyncQueue<QueryInput, RelationData>;

    constructor(config: DuckDBOverHttpConfig, id: string) {
        this.id = id;
        this.config = config;
        this.type = 'duckdb-over-http';

        this.queue = new AsyncQueue<QueryInput, RelationData>((input) => this.executeQueryInternal(input));
    }

    async abortQuery(): Promise<boolean> {
        this.queue.cancelAll(ERROR_MESSAGE_QUERY_ABORTED);
        return await this.sendCancel();

    }

    async sendCancel(): Promise<boolean> {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json'
        };
        if (this.config.useToken) {
            headers['X-API-Key'] = this.config.token!;
        }
        const response = await fetch(this.config.url + "/api/cancel", {
            method: 'POST',
            headers,
        });

        if (!response.ok) {
            throw new Error(await response.text());
        }

        console.log("Cancel request sent to server");
        return true;

    }

    canHandleMultiTab(): boolean {
        return true;
    }

    private async getText(endpoint: 'dash-dir' | 'fs/cwd'): Promise<string> {
        const headers: Record<string, string> = {};
        if (this.config.useToken) {
            headers['X-API-Key'] = this.config.token!;
        }
        const response = await fetch(`${this.config.url}/api/${endpoint}`, {
            method: 'GET',
            headers,
        });

        if (!response.ok) {
            throw new Error(await response.text());
        }
        return response.text();
    }

    /** The absolute path the server resolves relative file names against. */
    getWorkingDirectory(): Promise<string> {
        return this.getText('fs/cwd');
    }

    async getStorageRoot(): Promise<string> {
        // A storage root is a prefix that file names are concatenated onto, so it has to end in a
        // separator. The extension returns its data directory bare, without one - and on Windows it
        // is backslash-separated.
        const root = await this.getText('dash-dir');
        return /[/\\]$/.test(root) ? root : root + '/';
    }

    destroy(): Promise<void> {
        // no need to destroy anything
        return Promise.resolve();
    }

    async sendPing(): Promise<string | null> {
        try {
            const versionResult = await this.executeQuery("select version();", false);
            return versionResult.rows[0][0] as string;
        } catch (e) {
            return null;
        }
    }

    async executeQueryInternal(input: QueryInput): Promise<RelationData> {
        const {query, readOnly} = input;
        try {
            if (!readOnly) return await this.post(query);
            await this.post('BEGIN TRANSACTION READ ONLY;');
            try {
                return await this.post(query);
            } finally {
                await this.post('ROLLBACK;').catch(() => {});
            }
        } catch (error) {
            if (error instanceof Error && error.message.includes('INTERRUPT')) {
                throw new Error(ERROR_MESSAGE_QUERY_ABORTED);
            }
            throw error;
        }
    }

    /** The server's file endpoints (`/api/fs/write`, `/api/fs/move`, …); paths are relative to its working directory. */
    async fileRequest(operation: 'write' | 'move' | 'remove' | 'mkdir', body: Record<string, unknown>): Promise<void> {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json'
        };
        if (this.config.useToken) {
            headers['X-API-Key'] = this.config.token!;
        }
        const send = (endpoint: string) =>
            fetch(`${this.config.url}/api/${endpoint}`, {method: 'POST', body: JSON.stringify(body), headers});
        let response = await send(`fs/${operation}`).catch(() => null);
        // Extensions up to 0.4.1 only have `write-file`; their 404 has no CORS headers, so the fetch itself fails.
        if (operation === 'write' && (!response || response.status === 404)) response = await send('write-file');
        if (!response) throw new Error(`Could not reach ${this.config.url}`);
        if (!response.ok) {
            throw new Error(await response.text());
        }
    }

    private async post(query: string): Promise<RelationData> {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json'
        };
        if (this.config.useToken) {
            headers['X-API-Key'] = this.config.token!;
        }
        const response = await fetch(this.config.url + "/api/query", {
            method: 'POST',
            body: JSON.stringify({query, format: "compact_json"}),
            headers,
        });

        if (!response.ok) {
            throw new Error(await response.text());
        }

        const json: QueryResponse = await response.json();
        return {
            columns: json.columns.map((column: any) => ({
                name: column.name,
                type: duckDBTypeToValueType(column.type),
                id: column.name,
            })),
            rows: json.rows
        };
    }


    executeQuery = async (query: string, readOnly: boolean, formatResultToJson = true): Promise<RelationData> => {
        return enqueueStatements({query, readOnly, formatResultToJson}, this.queue);
    };

    mountFiles = async (files: File[]): Promise<void> => {
        toast.error('Importing file via Drag and Drop is not yet supported. Please use the CLI to import files.');
    };

    async checkConnectionState(): Promise<ConnectionStatus> {
        const version = await this.sendPing();
        if (version) {
            this.connectionStatus = {state: 'connected', version: version, message: `Connected to ${this.config.url}, version: ${version}`};
        } else {
            this.connectionStatus = {state: 'error', message: `Failed to ping ${this.config.url}`, version: undefined};
        }
        return this.connectionStatus;
    }

    initialise(): Promise<ConnectionStatus> {
        // initialise the connection by checking the connection state
        return this.checkConnectionState();
    }

    async updateConfig(config: Partial<DuckDBOverHttpConfig>): Promise<void> {
        this.config = {...this.config, ...config};
    }
}


import {DBConnectionSpec, isEngineAvailable, specToConnection} from "@/state/connections/configs";
import {DuckDBOverHttpConfig} from "@/state/connections/duckdb-over-http";
import {DatabaseConnection} from "@/model/database-connection";
import {XorDecrypt} from "@/lib/obfuscation";
import {IS_EXTENSION_BUILD} from "@/platform/global-data";


function parseConnectionParams(urlParams: URLSearchParams): DBConnectionSpec | undefined {
    // first get the "api" parameter
    if (!urlParams.has('api')) {
        console.info('No API parameter found');
        return undefined;
    }

    const api = urlParams.get('api');

    switch (api) {
        case 'http':
            // get the "path" parameter
            let url = urlParams.get('url');

            if (!url) {
                // if there is no url, use the same url as the current page
                const loc = window.location;
                url = `${loc.protocol}//${loc.host}`;
            }

            // optional: k for api key
            let key = undefined;
            let authentication: 'none' | 'token' = 'none';
            const enc_ey = urlParams.get('k');
            if (enc_ey) {
                key = XorDecrypt('DuckDB', enc_ey);
                authentication = 'token';
            }

            const httpconfig: DuckDBOverHttpConfig = {
                name: 'DuckDB',
                url: url,
                useToken: authentication === 'token',
                token: key
            }

            return {
                type: 'duckdb-over-http',
                config: httpconfig
            }
        case 'wasm':
            return {
                type: 'duckdb-wasm',
                config: {
                    name: 'DuckDB WASM',
                    url: urlParams.get('url') || undefined,
                    useToken: false,
                    token: undefined
                }
            }
        default:
            console.error('Unknown API:', api);
            return undefined;
    }
}

export async function getConnectionFromParams(urlParams: URLSearchParams): Promise<DatabaseConnection | undefined> {
    const connectionSpec = parseConnectionParams(urlParams);
    if (!connectionSpec || !isEngineAvailable(connectionSpec.type)) {
        return undefined;
    }

    const connection = specToConnection(connectionSpec);
    const state = await connection.checkConnectionState();
    if (state.state === 'connected') {
        return connection;
    }

    return undefined;
}


export async function getConnectionFromHistory(history: DBConnectionSpec[]): Promise<DatabaseConnection | undefined> {

    if (history.length === 0) {
        return undefined;
    }

    // iterate over the history in reverse order to find the most recent working connection
    for (let i = history.length - 1; i >= 0; i--) {
        if (!isEngineAvailable(history[i].type)) continue;
        const connection = specToConnection(history[i]);
        const state = await connection.initialise();
        if (state.state === 'connected') {
            return connection;
        }
    }

    return undefined;
}

export async function findWorkingConnection(urlParams: URLSearchParams, history: DBConnectionSpec[]): Promise<DatabaseConnection | undefined> {
    const connection = await getConnectionFromParams(urlParams);
    if (connection) {
        return connection;
    }

    const previous = await getConnectionFromHistory(history);
    if (previous || !IS_EXTENSION_BUILD) {
        return previous;
    }
    // a bookmarked page has no `?api=http`
    return await getConnectionFromParams(new URLSearchParams({api: 'http'}));
}

export function tryToFindWorkingConnection(history: DBConnectionSpec[]): Promise<DatabaseConnection | undefined> {
    return getConnectionFromHistory(history);
}
'use client';

import {useCallback, useEffect, useMemo, useState} from "react";
import {Code2, List, Plus, RefreshCw} from "lucide-react";
import {Button} from "@/components/ui/button";
import {ViewHeader} from "@/components/basics/basic-view/view-header";
import {ViewPadding} from "@/components/ui/view-padding";
import {SqlEditor} from "@/components/basics/sql-editor/sql-editor";
import {AttachDatabaseDialog} from "@/components/connections/attach-database-dialog";
import {TooltipWrapper} from "@/components/ui/tooltip-wrapper";
import {ConnectionsService} from "@/state/connections/connections-service";
import {DASH_INTERNAL_CATALOGS, SOURCES_FILE} from "@/platform/global-data";
import {getStorageMode} from "@/state/connections/duckdb-wasm/duckdb-wasm-provider";
import {useProjectsState} from "@/state/projects.state";
import {useFile, useWorkspace} from "@/state/workspace/workspace.state";
import {initProjectSources} from "@/state/sources/replay-sources";
import {useSourcesHealthState} from "@/state/sources/sources-health.state";
import {SourceSession} from "@/state/sources/source-session";
import {useDataSourcesState} from "@/state/data-sources.state";
import {appendStatement, parseAttach} from "@/state/sources/sources-manifest";
import {attachSource} from "@/state/sources/attach-source";
import {getErrorText} from "@/platform/error-handling";
import {cn} from "@/lib/utils";
import {isDebugMode} from "@/components/settings/about-content";

type ViewMode = 'manage' | 'sql';

interface ConnectionRow {
    alias: string;
    path: string | null;
    readonly: boolean;
    status: 'attached' | 'error';
    error?: string | null;
}

// System catalogs that are never user connections.
const SYSTEM_DATABASES = ['memory', 'system', 'temp'];

/**
 * The per-project Connections tab (`/projects/<id>/connections`). Manages the project's
 * `sources.sql` manifest (the single source of truth - the state layer still calls these sources)
 * as a simple list ⇄ SQL view. The list is derived: attached databases come from the live catalog
 * (`duckdb_databases()`), and declared-but-failed connections come from the last replay
 * (sources-health). Editing the SQL / attaching a database rewrites `sources.sql`.
 */
export function ConnectionsView() {
    const projectId = useProjectsState((s) => s.currentProjectId);
    const projectSources = useFile(SOURCES_FILE) ?? "";
    const setProjectSources = useCallback((text: string) => useWorkspace.getState().write(SOURCES_FILE, text), []);

    const [mode, setMode] = useState<ViewMode>('manage');
    const [attached, setAttached] = useState<ConnectionRow[]>([]);
    const [manifest, setManifest] = useState<string>(projectSources);
    const [busy, setBusy] = useState(false);
    const [addOpen, setAddOpen] = useState(false);
    const health = useSourcesHealthState((s) => s.results);
    const isMemory = getStorageMode() === 'memory';

    const isDebug = isDebugMode();

    const hidden_databases = SYSTEM_DATABASES.concat(isDebug ? [] : DASH_INTERNAL_CATALOGS);

    const fetchAttached = useCallback(async () => {
        const res = await ConnectionsService.getInstance().executeQuery(
            `SELECT database_name, path, readonly
             FROM duckdb_databases()
             WHERE database_name NOT IN (${hidden_databases.map((d) => `'${d}'`).join(', ')})
             ORDER BY database_name`,
            true,
        );
        setAttached(res.rows.map((r): ConnectionRow => ({
            alias: String(r[0]),
            path: r[1] == null ? null : String(r[1]),
            readonly: Boolean(r[2]),
            status: 'attached',
        })));
    }, []);

    // Keep the editor draft in sync with the stored manifest (resets when switching projects, and
    // after a save writes the project's sources.sql back).
    useEffect(() => {
        setManifest(projectSources);
    }, [projectId, projectSources]);

    useEffect(() => {
        void fetchAttached();
    }, [fetchAttached]);

    // Declared-but-failed connections from the last replay (a moved/missing file, a catalog error, …),
    // excluding any alias that did end up attached.
    const rows = useMemo<ConnectionRow[]>(() => {
        const attachedAliases = new Set(attached.map((r) => r.alias));
        const failed: ConnectionRow[] = health
            .filter((h) => !h.ok)
            .map((h): ConnectionRow => {
                const parsed = parseAttach(h.statement);
                return {
                    alias: parsed?.alias ?? "(statement)",
                    path: parsed?.path ?? null,
                    readonly: parsed?.readonly ?? false,
                    status: 'error',
                    error: h.error,
                };
            })
            .filter((r) => !attachedAliases.has(r.alias));
        return [...attached, ...failed];
    }, [attached, health]);

    const needsAttention = rows.filter((r) => r.status === 'error').length;

    const saveManifest = useCallback(async (text: string) => {
        setBusy(true);
        try {
            if (projectId) await setProjectSources(text);
            await initProjectSources();
            await fetchAttached();
        } finally {
            setBusy(false);
        }
    }, [fetchAttached, projectId, setProjectSources]);

    const reAttachAll = useCallback(async () => {
        setBusy(true);
        try {
            await initProjectSources();
            await fetchAttached();
        } finally {
            setBusy(false);
        }
    }, [fetchAttached]);

    const addConnection = useCallback(async (path: string) => {
        const statement = await attachSource(path);
        // run directly rather than via the replay, so the ledger has to be told about it
        SourceSession.instance().record(statement);
        if (projectId && !projectSources.includes(statement)) await setProjectSources(appendStatement(projectSources, statement));
        await fetchAttached();
        await useDataSourcesState.getState().refreshAllConnections();
    }, [fetchAttached, projectId, projectSources, setProjectSources]);

    return (
        <ViewPadding active addPaddingBottom className="h-full flex flex-col" classNameParent={'bg-accent'}>
            <ViewHeader
                title="Data Connections"
                subtitle={
                    <span className="text-muted-foreground">
                        {rows.length} declared
                        {needsAttention > 0 && <> · <span
                            className="text-destructive">{needsAttention} need attention</span></>}
                    </span>
                }
                actionButtons={
                    <div className="flex items-center gap-2">
                        <ModeToggle mode={mode} onChange={setMode}/>
                        <TooltipWrapper message="Re-attach all connections">
                            <Button variant="ghost" size="icon" className="h-8 w-8" disabled={busy}
                                    onClick={reAttachAll}>
                                <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")}/>
                            </Button>
                        </TooltipWrapper>
                        <Button size="sm" disabled={busy} onClick={() => setAddOpen(true)}>
                            <Plus className="mr-1 h-4 w-4"/> Attach
                        </Button>
                    </div>
                }
            />

            <div className="bg-card border rounded-2xl w-full h-full flex flex-col min-h-0 overflow-hidden">
                {isMemory && (
                    <div className="px-4 py-2 text-xs text-muted-foreground border-b">
                        Running in memory mode — connections are not persisted across reloads.
                    </div>
                )}

                {mode === 'manage' ? (
                    <div className="flex-1 min-h-0 overflow-y-auto">
                        {rows.length === 0 ? (
                            <div
                                className="h-full flex flex-col items-center justify-center gap-1 text-muted-foreground">
                                <div className="text-sm">No connections yet.</div>
                                <div className="text-xs">Attach a database, or add reads in the SQL view.</div>
                            </div>
                        ) : (
                            rows.map((row) => <ConnectionListItem key={`${row.status}:${row.alias}`} row={row}/>)
                        )}
                    </div>
                ) : (
                    <SqlView manifest={manifest} onManifestChange={setManifest} onSave={saveManifest} busy={busy}/>
                )}
            </div>

            <AttachDatabaseDialog isOpen={addOpen} onClose={() => setAddOpen(false)} onAttach={addConnection}/>
        </ViewPadding>
    );
}

function ModeToggle({mode, onChange}: { mode: ViewMode; onChange: (m: ViewMode) => void }) {
    return (
        <div className="inline-flex rounded-md border overflow-hidden">
            <Button
                variant={mode === 'manage' ? 'secondary' : 'ghost'} size="sm" className="h-8 rounded-none border-0"
                onClick={() => onChange('manage')}
            >
                <List className="mr-1 h-4 w-4"/> Manage
            </Button>
            <Button
                variant={mode === 'sql' ? 'secondary' : 'ghost'} size="sm"
                className="h-8 rounded-none border-0 border-l"
                onClick={() => onChange('sql')}
            >
                <Code2 className="mr-1 h-4 w-4"/> sources.sql
            </Button>
        </div>
    );
}

function ConnectionListItem({row}: { row: ConnectionRow }) {
    const dot = row.status === 'attached'
        ? <span className="h-2 w-2 rounded-full bg-green-500 shrink-0"/>
        : <span className="h-2 w-2 rounded-full bg-red-500 shrink-0"/>;
    return (
        <div className="flex items-center gap-3 px-4 py-3 border-b last:border-b-0">
            {dot}
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <span className="font-mono text-sm truncate">{row.alias}</span>
                    {row.readonly &&
                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">read-only</span>}
                </div>
                <div className="text-xs text-muted-foreground font-mono truncate">
                    {row.path ?? ''}
                </div>
                {row.error && <div className="text-xs text-destructive break-words">{getErrorText(row.error)}</div>}
            </div>
            <span className={cn("text-xs", row.status === 'attached' ? "text-muted-foreground" : "text-destructive")}>
                {row.status === 'attached' ? 'attached' : 'failed'}
            </span>
        </div>
    );
}

function SqlView({manifest, onManifestChange, onSave, busy}: {
    manifest: string;
    onManifestChange: (text: string) => void;
    onSave: (text: string) => void;
    busy: boolean;
}) {
    return (
        <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0">
                <SqlEditor
                    embedded
                    language="sql"
                    displayCode={manifest}
                    onCodeChange={onManifestChange}
                    showLineNumbers
                    height="100%"
                    width="100%"
                />
            </div>
            <div className="flex items-center justify-end gap-2 p-3 border-t">
                <span className="text-xs text-muted-foreground mr-auto">Runs on project open. Source of truth.</span>
                <Button size="sm" disabled={busy} onClick={() => onSave(manifest)}>Save &amp; re-attach</Button>
            </div>
        </div>
    );
}

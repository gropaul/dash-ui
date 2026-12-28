import {ConnectionsService} from "@/state/connections/connections-service";
import {formatValueForSql} from "@/platform/sql-utils";
import {aliasFromPath, buildAttachStatement} from "@/state/sources/sources-manifest";

/** Whether `path` names a file; `https:`, `s3:`, `ducklake:` … do not, a Windows drive (`C:`) does. */
export function isFilePath(path: string): boolean {
    return !/^[a-z][a-z0-9+.-]+:/i.test(path);
}

/** Attach the database at `path` and return the statement that did. Throws what the user should read. */
export async function attachSource(path: string): Promise<string> {
    const connection = ConnectionsService.getInstance().getDatabaseConnection();
    const alias = aliasFromPath(path);

    // ATTACH creates a missing file, and IF NOT EXISTS ignores a second database of the same name.
    if (isFilePath(path)) {
        const pattern = path.replace(/[*?[]/g, '[$&]');
        const found = await connection.executeQuery(`SELECT 1 FROM glob(${formatValueForSql(pattern)}) LIMIT 1;`, false);
        if (found.rows.length === 0) throw new Error(`There is no file at ${path}`);
    }
    const sameName = await connection.executeQuery(
        `SELECT path FROM duckdb_databases() WHERE lower(database_name) = lower(${formatValueForSql(alias)});`, false);
    if (sameName.rows.length > 0 && sameName.rows[0][0] !== path) {
        throw new Error(`A database named "${alias}" is already attached, from ${sameName.rows[0][0]}`);
    }

    if (/^https?:/i.test(path)) {
        await connection.executeQuery("INSTALL httpfs;", false);
        await connection.executeQuery("LOAD httpfs;", false);
    }
    const statement = buildAttachStatement(path, alias, false);
    await connection.executeQuery(statement, false);
    return statement;
}

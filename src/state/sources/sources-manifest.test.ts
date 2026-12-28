import {describe, expect, it} from "vitest";
import {buildAttachStatement, parseAttach} from "@/state/sources/sources-manifest";
import {isFilePath} from "@/state/sources/attach-source";

describe("sources manifest", () => {
    it("reads back a path with a quote in it", () => {
        const statement = buildAttachStatement("/data/it's.duckdb", "it_s", true);
        expect(statement).toBe("ATTACH IF NOT EXISTS '/data/it''s.duckdb' AS it_s (READ_ONLY);");
        expect(parseAttach(statement)).toEqual({path: "/data/it's.duckdb", alias: "it_s", readonly: true});
    });

    it("tells files from URLs", () => {
        for (const path of ["a.duckdb", "/data/a.duckdb", "~/a.duckdb", "C:\\data\\a.duckdb"]) expect(isFilePath(path)).toBe(true);
        for (const path of ["https://x.org/a.duckdb", "s3://bucket/a.duckdb", "ducklake:meta.db"]) expect(isFilePath(path)).toBe(false);
    });
});

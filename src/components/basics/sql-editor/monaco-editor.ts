import dynamic from "next/dynamic";

/** Monaco: part of the build in the DuckDB extension, from the CDN elsewhere. */
export const MonacoEditor = dynamic(async () => {
    if (process.env.NEXT_PUBLIC_DASH_EXTENSION === '1') {
        const {loader} = await import("@monaco-editor/react");
        loader.config({monaco: await import("./bundled-monaco")});
    }
    return (await import("@monaco-editor/react")).default;
}, {ssr: false});

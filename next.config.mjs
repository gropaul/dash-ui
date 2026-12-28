import {execSync} from 'child_process';
import fs from 'fs';

// Read the base version from package.json
const packageJson = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
const baseVersion = packageJson.version;

// Determine commit hash and a build version based on commit count
const commitHash = execSync('git rev-parse --short HEAD').toString().trim();
const buildVersion = execSync('git rev-list --count HEAD').toString().trim();

/** @type {import('next').NextConfig} */

// The DuckDB extension embeds the build and is the engine itself, so its build leaves DuckDB WASM out.
const emitDuckDBWasm = process.env.NEXT_PUBLIC_DASH_EXTENSION !== '1';

const nextConfig = {
    transpilePackages: ['@duckdb/react-duckdb'],
    reactStrictMode: false,
    output: 'export',

    // Next locks its dist dir per dev server, so a second `next dev` on the default
    // one exits. The Playwright e2e server sets NEXT_DIST_DIR (see playwright.config.ts)
    // to get its own, and can then run alongside a regular `pnpm dev`.
    distDir: process.env.NEXT_DIST_DIR ?? '.next',

    // basePath: process.env.NEXT_PUBLIC_BASE_PATH,

    images: {
        unoptimized: true,
    },
    env: {
        // set in every build, so that the others drop the code for the extension
        NEXT_PUBLIC_DASH_EXTENSION: process.env.NEXT_PUBLIC_DASH_EXTENSION ?? '',
        NEXT_PUBLIC_BASE_VERSION: baseVersion,
        NEXT_PUBLIC_BUILD_VERSION: buildVersion,
        NEXT_PUBLIC_COMMIT_HASH: commitHash,
    },
    async headers() {
        return [
            {
                source: "/(.*)", // apply to all routes
                headers: [
                    {
                        key: "Cross-Origin-Embedder-Policy",
                        value: "require-corp",
                    },
                    {
                        key: "Cross-Origin-Opener-Policy",
                        value: "same-origin",
                    },
                ],
            },
        ];
    },

    webpack(config, {isServer, dev}) {
        config.output.webassemblyModuleFilename = isServer && !dev ? '..static/wasm/[name].[moduleHash].wasm' : 'static/wasm/[name].[moduleHash].wasm'
        config.experiments = {...config.experiments, asyncWebAssembly: true}

        // `import text from './file.md?raw'` gives the file's text (Vitest does the same natively).
        config.module.rules.push({resourceQuery: /raw/, type: 'asset/source'})
        // DuckDB WASM's worker scripts, as `new URL(…, import.meta.url)` names them: copied as they are, not bundled.
        config.module.rules.push({
            test: /@duckdb[\\/]duckdb-wasm[\\/]dist[\\/]duckdb-browser-.*\.worker\.js$/,
            type: 'asset/resource',
            generator: {filename: 'static/wasm/[name].[contenthash][ext]', emit: emitDuckDBWasm},
        })

        config.module.rules.push({
            test: /.*\.wasm$/,
            type: "asset/resource",
            generator: {
                filename: "static/wasm/[name].[contenthash][ext]",
                emit: emitDuckDBWasm,
            },
        })
        return config;
    }
}


export default nextConfig;
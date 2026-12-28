// Copies files of npm packages that the app would load from a CDN into the build, for `pnpm build:extension`.
import fs from 'fs';
import path from 'path';

const ASSETS = [
    {
        // the parts of the Monaco editor that SQL and Markdown need
        from: 'node_modules/monaco-editor/min/vs',
        to: 'out/monaco/vs',
        files: [
            /^loader\.js$/,
            /^editor\/editor\.main\.(js|css)$/,
            /^editor\.api-/,
            /^(basic-languages\/)?monaco\.contribution/,
            /^nls\.messages-loader\.js$/,
            /^workers-/,
            /^(sql|markdown)-/,
            /^assets\/editor\.worker-/,
        ],
    },
];

for (const {from, to, files} of ASSETS) {
    const available = fs.readdirSync(from, {recursive: true}).map((file) => file.replaceAll('\\', '/'));
    for (const pattern of files) {
        const matches = available.filter((file) => pattern.test(file));
        if (matches.length === 0) throw new Error(`No file in ${from} matches ${pattern}`);
        for (const file of matches) {
            fs.mkdirSync(path.dirname(path.join(to, file)), {recursive: true});
            fs.copyFileSync(path.join(from, file), path.join(to, file));
        }
    }
}

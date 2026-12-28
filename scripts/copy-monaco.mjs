// Copies the parts of the Monaco editor that SQL and Markdown need into out/monaco, for `pnpm build:extension`.
import fs from 'fs';
import path from 'path';

const source = path.resolve('node_modules/monaco-editor/min/vs');
const target = path.resolve('out/monaco/vs');

const NEEDED = [
    /^loader\.js$/,
    /^editor\/editor\.main\.(js|css)$/,
    /^editor\.api-/,
    /^(basic-languages\/)?monaco\.contribution/,
    /^nls\.messages-loader\.js$/,
    /^workers-/,
    /^(sql|markdown)-/,
    /^assets\/editor\.worker-/,
];

const files = fs.readdirSync(source, {recursive: true}).map((file) => file.replaceAll('\\', '/'));
for (const pattern of NEEDED) {
    const matches = files.filter((file) => pattern.test(file));
    if (matches.length === 0) throw new Error(`No file of monaco-editor matches ${pattern}`);
    for (const file of matches) {
        fs.mkdirSync(path.dirname(path.join(target, file)), {recursive: true});
        fs.copyFileSync(path.join(source, file), path.join(target, file));
    }
}

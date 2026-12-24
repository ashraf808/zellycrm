#!/usr/bin/env node
// npm run demo: puts the page together. The engine comes from src/, so the page never has a copy of its own that could grow old.
import fs from 'node:fs';
import { rolldown } from 'rolldown';

const at = (f) => new URL(f, import.meta.url), read = (f) => fs.readFileSync(at(`src/${f}`), 'utf8');
const bundle = await rolldown({ input: at('src/engine.ts').pathname });
const { output } = await bundle.generate({ format: 'iife', name: 'G', minify: true });
const sim = `// result of npm run sim\nconst SIM=${JSON.stringify(JSON.parse(fs.readFileSync(at('../sim/result.json'), 'utf8')))};\n`;
const page = `${read('frame.html')}<script>\n${output[0].code.trim()}\n{\n${[read('data.js'), sim, ...['grow.js', 'app.js', 'grow-view.js', 'view.js'].map(read)].join('\n')}}\n</script>\n</body>\n</html>\n`;
fs.writeFileSync(at('index.html'), page);
console.log(`demo/index.html, ${Math.round(page.length / 1024)} KB`);

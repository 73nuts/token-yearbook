// Run the browser collector on this computer's logs and compare it with src/collect.py.
//   node site/check_collect.mjs [year]
//   HOME=site/fixtures/home node site/check_collect.mjs 2026   (made-up logs of the tools this computer lacks)
// Prints only counts and the first differing record's date, never log content.
import {execFileSync} from 'node:child_process';
import {openAsBlob, readFileSync, readdirSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, relative} from 'node:path';
import vm from 'node:vm';

const year = +(process.argv[2] || new Date().getFullYear());
const here = new URL('.', import.meta.url).pathname;
const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(e =>
  e.isDirectory() ? walk(join(d, e.name)) : /\.jsonl?$/.test(e.name) ? [join(d, e.name)] : []);
const files = [];
for (const root of [join(homedir(), '.claude', 'projects'), join(homedir(), '.codex', 'sessions'), join(homedir(), '.kimi-code', 'sessions'), join(homedir(), '.gemini', 'tmp'),
  join(homedir(), 'Library', 'Application Support', 'Claude', 'local-agent-mode-sessions')]) {
  try { statSync(root); } catch { continue; }
  for (const f of walk(root)) {
    const blob = await openAsBlob(f), st = statSync(f);
    files.push({path: relative(join(root, '..'), f), file: {name: f.split('/').pop(), size: st.size, lastModified: st.mtimeMs,
      text: () => blob.text(), stream: () => blob.stream()}});
  }
}
const got = await new Promise(resolve => {
  const self = {postMessage: m => m.summary && resolve(m.summary)};
  vm.runInNewContext(readFileSync(join(here, 'public/app/collect-worker.js'), 'utf8'),
    {self, TextDecoderStream, Date, JSON, Math, Number, Array, Map, Set, String, Error, isNaN, console});
  // three picks, as a visitor would make them: two halves, then everything again (all already seen)
  const h = files.length >> 1;
  (async () => {
    for (const add of [files.slice(0, h), files.slice(h), files]) await self.onmessage({data: {add, year}});
    await self.onmessage({data: {finish: true}});
  })();
});
const want = JSON.parse(execFileSync('python3', ['-c',
  `import sys,json; sys.path.insert(0,'${here}../src'); import collect; print(json.dumps(collect.summary(${year})))`],
  {maxBuffer: 1 << 28}).toString());
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let bad = 0;
for (const k of ['hours', 'missing_sources', 'skipped_lines']) if (!same(got[k], want[k])) { bad++; console.log('differs:', k, JSON.stringify(got[k]).slice(0, 200), JSON.stringify(want[k]).slice(0, 200)); }
if (got.records.length !== want.records.length) { bad++; console.log('records:', got.records.length, 'vs', want.records.length); }
const i = got.records.findIndex((r, i) => !same(r, want.records[i]));
if (i >= 0) { bad++; console.log('first differing record:', got.records[i].date, got.records[i].source); }
console.log(bad ? 'MISMATCH' : `same: ${got.records.length} records, ${files.length} files`);

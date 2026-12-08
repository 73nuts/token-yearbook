// The browser twin of src/collect.py: same rules, same summary shape, run in a Web Worker on
// files the visitor picked. Nothing leaves the page: no fetch, no storage. Only date, hour, tool,
// model and token counts are kept; every other part of a log line is dropped as soon as it is read.
//
// Claude Cowork  local_*/.claude/projects/**.jsonl   Claude Code transcripts; other files under local_*/ are skipped
// Codex          rollout-*.jsonl                      token_count events carry a running total; usage is the increase
// Gemini CLI     chats/**/session-*.jsonl (or .json)  one count per message id, the copy with the most tokens;
//                                                     new input = input - cached + tool, output = output + thoughts
// Kimi Code      agents/*/wire.jsonl                  usage.record lines of scope "turn"; an exact repeat in a file counts once
// Claude Code    any other *.jsonl                    one assistant message per (message.id, requestId): most tokens, then earliest
// A model name drops a "[1m]" context marker and a "vendor/" prefix.

const int = v => {
  if (!v) return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error('not a number');
  return Math.trunc(n);
};
const local = ts => {
  const t = new Date(ts);
  if (typeof ts !== 'string' || isNaN(t)) throw new Error('bad time');
  return t;
};

const modelId = m => typeof m === 'string' ? m.split('[')[0].split('/').pop() : m;

function sourceOf(path) {
  if (/(^|\/)chats\/(.*\/)?session-[^/]*\.jsonl?$/.test(path)) return 'gemini';
  if (!path.endsWith('.jsonl')) return null;
  if (/(^|\/)local_[^/]+\//.test(path)) return path.includes('/.claude/projects/') ? 'cowork' : null;
  if (/(^|\/)agents\/[^/]+\/wire\.jsonl$/.test(path)) return 'kimi';
  return /(^|\/)rollout-[^/]*\.jsonl$/.test(path) ? 'codex' : 'claude';
}

async function* lines(file) {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    const parts = (rest + value).split('\n');
    rest = parts.pop();
    yield* parts;
  }
  if (rest) yield rest;
}

// Claude Code transcript rules, shared by Claude Code and Claude Cowork.
async function transcripts(files, year, tick, {msgs}) {
  let bad = 0;
  const y = String(year);
  for (const f of files) {
    try {
      for await (const line of lines(f)) {
        if (!line.includes('"usage"') || !line.includes('"assistant"') || !line.includes(y)) continue;
        try {
          const o = JSON.parse(line), m = o.message, u = m.usage;
          if (u === undefined) throw new Error('no usage');
          if (o.type !== 'assistant' || m.model == null || m.model === '<synthetic>') continue;
          const t = local(o.timestamp);
          if (t.getFullYear() !== year) continue;
          const n = [int(u.input_tokens), int(u.output_tokens), int(u.cache_read_input_tokens), int(u.cache_creation_input_tokens)];
          const key = JSON.stringify([m.id ?? null, o.requestId ?? null]), have = msgs.get(key), sum = n[0] + n[1] + n[2] + n[3];
          if (!have || sum > have[3] || (sum === have[3] && t < have[0])) msgs.set(key, [t, modelId(m.model), n, sum]);
        } catch { bad++; }
      }
    } catch { bad++; }
    tick(f.size);
  }
  return bad;
}

async function codex(files, year, tick, {events}) {
  let bad = 0;
  for (const f of files) {
    let model = null, prev = null;
    try {
      for await (const line of lines(f)) {
        if (!line.includes('"turn_context"') && !line.includes('"token_count"')) continue;
        try {
          const o = JSON.parse(line), p = o.payload || {};
          if (o.type === 'turn_context') { model = modelId(p.model) || model; continue; }
          if (p.type !== 'token_count' || !p.info) continue;
          const tot = p.info.total_token_usage;
          const cur = [tot.input_tokens, tot.cached_input_tokens ?? 0, tot.output_tokens, tot.total_tokens];
          if (cur.some(v => typeof v !== 'number')) throw new Error('bad usage');
          const d = prev === null ? cur : cur.map((v, i) => v - prev[i]);
          prev = cur;
          if (d[3] <= 0) continue;
          const t = local(o.timestamp);
          // Codex counts cached input inside input_tokens; split it out like Claude does.
          if (t.getFullYear() === year) events.push([t, model || 'gpt', d[0] - d[1], d[2], d[1], 0, d[3]]);
        } catch { bad++; }
      }
    } catch { bad++; }
    tick(f.size);
  }
  return bad;
}

async function gemini(files, year, tick, {msgs}) {
  let bad = 0;
  for (const f of files) {
    let records;
    try {
      if (f.name.endsWith('.json')) {
        records = JSON.parse(await f.text()).messages;
        if (!Array.isArray(records)) throw new Error('messages');
      } else {
        records = [];
        for await (const line of lines(f)) if (line.includes('"tokens"')) records.push(line);
      }
    } catch { bad++; tick(f.size); continue; }
    for (let o of records) {
      try {
        if (typeof o === 'string') o = JSON.parse(o);
        if (typeof o !== 'object' || o === null || Array.isArray(o)) throw new Error('not a record');
        const k = o.tokens;
        if (o.type !== 'gemini' || !k) continue;
        if (typeof k !== 'object') throw new Error('bad tokens');
        const cached = int(k.cached);
        const n = [int(k.input) - cached + int(k.tool), int(k.output) + int(k.thoughts), cached, 0];
        const t = local(o.timestamp);
        if (o.id === undefined) throw new Error('no id');
        const have = msgs.get(o.id), sum = n[0] + n[1] + n[2];
        if (t.getFullYear() === year && (!have || sum > have[3] || (sum === have[3] && t < have[0])))
          msgs.set(o.id, [t, modelId(o.model) || 'gemini', n, sum]);
      } catch { bad++; }
    }
    tick(f.size);
  }
  return bad;
}

async function kimi(files, year, tick, {events}) {
  let bad = 0;
  for (const f of files) {
    const seen = new Set();
    try {
      for await (const line of lines(f)) {
        if (!line.includes('"usage.record"')) continue;
        try {
          const o = JSON.parse(line);
          if (o.type !== 'usage.record' || o.usageScope !== 'turn') continue;
          const u = o.usage;
          if (u == null) throw new Error('no usage');
          const n = [int(u.inputOther), int(u.output), int(u.inputCacheRead), int(u.inputCacheCreation)];
          if (o.time === undefined) throw new Error('no time');
          const key = JSON.stringify([o.time, o.model ?? null, n]), sum = n[0] + n[1] + n[2] + n[3];
          if (sum <= 0 || seen.has(key)) continue;
          seen.add(key);
          const t = local(o.time);
          if (t.getFullYear() === year) events.push([t, modelId(o.model) || 'kimi', ...n, sum]);
        } catch { bad++; }
      }
    } catch { bad++; }
    tick(f.size);
  }
  return bad;
}

const pad = n => String(n).padStart(2, '0');
// the latest moment of a day counts 00:00-05:59 as the night before running on
const lateKey = hm => (+hm.slice(0, 2) < 6 ? 24 : 0) * 60 + +hm.slice(0, 2) * 60 + +hm.slice(3);

// One worker holds one visitor's picks. {add} reads only the files it has not seen and adds them
// to running totals, so a message met again in a later pick still counts once; {finish} turns the
// totals into the summary. Sources run in the same order as src/collect.py.
const READERS = {claude: transcripts, cowork: transcripts, codex, gemini, kimi};
const state = Object.fromEntries(Object.keys(READERS).map(k => [k, {msgs: new Map(), events: [], bad: 0, found: false}]));
const seen = new Set();
let YEAR;

self.onmessage = async ({data}) => {
  if (data.add) {
    YEAR ??= data.year;
    const groups = {};
    // each item is {file, path}: Safari drops a File's webkitRelativePath on its way into a worker
    for (const {file: f, path} of data.add) {
      const s = sourceOf(path);
      // the same file picked twice, from a parent or a child folder, has the same tail of its path
      const key = `${path.split('/').slice(-4).join('/')}|${f.size}|${f.lastModified}`;
      if (s && !seen.has(key)) { seen.add(key); (groups[s] ||= []).push(f); }
    }
    const bytes = Object.fromEntries(Object.entries(groups).map(([s, fs]) => [s, fs.reduce((a, f) => a + f.size, 0)]));
    self.postMessage({found: bytes});
    const all = Object.values(bytes).reduce((a, b) => a + b, 0);
    let done = 0, last = 0;
    const tick = n => {
      done += n;
      if (Date.now() - last > 120) { last = Date.now(); self.postMessage({progress: all ? done / all : 1}); }
    };
    for (const [name, fs] of Object.entries(groups)) {
      state[name].found = true;
      state[name].bad += await READERS[name](fs, YEAR, tick, state[name]);
    }
    self.postMessage({added: bytes});
  }
  if (data.finish) {
    const rows = new Map(), hours = Array(24).fill(0), missing = [], skipped = {};
    for (const [name, st] of Object.entries(state)) {
      if (!st.found) { missing.push(name); continue; }
      if (st.bad) skipped[name] = st.bad;
      const events = st.events.concat([...st.msgs.values()].map(([t, model, n, sum]) => [t, model, ...n, sum]));
      for (const [t, model, ...n] of events) {
        const date = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
        const key = JSON.stringify([date, name, model]);
        const r = rows.get(key) || rows.set(key, [0, 0, 0, 0, 0, null]).get(key);
        for (let k = 0; k < 5; k++) r[k] += n[k];
        const hm = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
        if (r[5] === null || lateKey(hm) > lateKey(r[5])) r[5] = hm;
        hours[t.getHours()] += n[4];
      }
    }
    const records = [...rows].map(([k, r]) => [JSON.parse(k), r])
      .sort(([a], [b]) => a.join('\0') < b.join('\0') ? -1 : 1)
      .map(([[date, source, model], r]) => ({date, source, model, input_tokens: r[0], output_tokens: r[1],
        cache_read_tokens: r[2], cache_creation_tokens: r[3], provider_total_tokens: r[4], latest_time: r[5]}));
    self.postMessage({summary: {schema: 'token-yearbook/1', year: YEAR, generated_at: new Date().toISOString().slice(0, 19),
      records, hours, missing_sources: missing, skipped_lines: skipped}});
  }
};

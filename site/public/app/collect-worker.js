// The browser twin of src/collect.py: same rules, same summary shape, run in a Web Worker on
// files the visitor picked. Nothing leaves the page: no fetch, no storage. Only date, hour, tool,
// model and token counts are kept; every other part of a log line is dropped as soon as it is read.
//
// Claude Code  any other *.jsonl      one assistant message per (message.id, requestId): most tokens, then earliest
// Codex        rollout-*.jsonl       token_count events carry a running total; usage is the increase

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

function sourceOf(file) {
  const path = file.webkitRelativePath || file.relativePath || file.name;
  if (!path.endsWith('.jsonl')) return null;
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

async function claude(files, year, tick) {
  const msgs = new Map();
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
          if (!have || sum > have[3] || (sum === have[3] && t < have[0])) msgs.set(key, [t, m.model, n, sum]);
        } catch { bad++; }
      }
    } catch { bad++; }
    tick(f.size);
  }
  return {events: [...msgs.values()].map(([t, model, n, sum]) => [t, model, ...n, sum]), bad};
}

async function codex(files, year, tick) {
  const events = [];
  let bad = 0;
  for (const f of files) {
    let model = null, prev = null;
    try {
      for await (const line of lines(f)) {
        if (!line.includes('"turn_context"') && !line.includes('"token_count"')) continue;
        try {
          const o = JSON.parse(line), p = o.payload || {};
          if (o.type === 'turn_context') { model = p.model || model; continue; }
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
  return {events, bad};
}

const pad = n => String(n).padStart(2, '0');
// the latest moment of a day counts 00:00-05:59 as the night before running on
const lateKey = hm => (+hm.slice(0, 2) < 6 ? 24 : 0) * 60 + +hm.slice(0, 2) * 60 + +hm.slice(3);

self.onmessage = async ({data: {files, year}}) => {
  const groups = {claude: [], codex: []}, seen = new Set();
  for (const f of files) {
    const s = sourceOf(f), key = `${f.name}|${f.size}|${f.lastModified}|${f.webkitRelativePath || f.relativePath || ''}`;
    if (s && !seen.has(key)) { seen.add(key); groups[s].push(f); }
  }
  const bytes = files.reduce((a, f) => a + (sourceOf(f) ? f.size : 0), 0);
  let done = 0, last = 0;
  const tick = n => {
    done += n;
    if (Date.now() - last > 120) { last = Date.now(); self.postMessage({progress: bytes ? done / bytes : 1}); }
  };
  const rows = new Map(), hours = Array(24).fill(0), missing = [], skipped = {};
  for (const [name, read] of [['claude', claude], ['codex', codex]]) {
    if (!groups[name].length) { missing.push(name); continue; }
    const {events, bad} = await read(groups[name], year, tick);
    if (bad) skipped[name] = bad;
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
  self.postMessage({summary: {schema: 'token-yearbook/1', year, generated_at: new Date().toISOString().slice(0, 19),
    records, hours, missing_sources: missing, skipped_lines: skipped}});
};

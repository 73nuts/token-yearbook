// tokens.fatecandle.com: static files, plus the one thing that needs a server, a shared link.
//
// Nothing reaches this Worker unless a visitor presses 「生成我的专属链接」. Then the page sends
// the numbers summary (date, hour, tool, model, token counts) and the square card picture; the
// summary is rebuilt here from known fields only, so nothing else can be stored.
//
//   POST   /api/reports        {summary, theme, card}  -> {id, key}
//   GET    /api/reports/<id>   -> {summary, theme}
//   DELETE /api/reports/<id>   header X-Delete-Key      -> 204
//   GET    /r/<id>             the report page, with the sharer's card as the link preview
//   GET    /r/<id>/card.jpg

const THEMES = ['aura', 'sunset', 'candy', 'garden', 'sky', 'citrus', 'vinyl'];
const PER_HOUR = 20;  // links one network address may create per hour
const ID = /^[0-9A-Za-z]{8}$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'},
});
const fail = (status, error) => json({error}, status);

function random(n) {
  const abc = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  return [...crypto.getRandomValues(new Uint8Array(n))].map(b => abc[b % 62]).join('');
}
async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Rebuild the summary from known fields; anything else is dropped. Throws on a wrong shape.
function clean(s) {
  const int = v => { if (!Number.isSafeInteger(v) || v < 0) throw new Error('count'); return v; };
  const text = (v, re) => { if (typeof v !== 'string' || !re.test(v)) throw new Error('text'); return v; };
  if (!s || !Array.isArray(s.records) || s.records.length > 5000 || !Number.isInteger(s.year)) throw new Error('shape');
  const records = s.records.map(r => ({
    date: text(r.date, /^\d{4}-\d{2}-\d{2}$/),
    source: text(r.source, /^[a-z]{2,12}$/),
    model: r.model == null ? null : text(r.model, /^[\w.:\-<>]{1,64}$/),
    input_tokens: int(r.input_tokens), output_tokens: int(r.output_tokens),
    cache_read_tokens: int(r.cache_read_tokens), cache_creation_tokens: int(r.cache_creation_tokens),
    provider_total_tokens: int(r.provider_total_tokens),
    latest_time: r.latest_time == null ? null : text(r.latest_time, /^\d{2}:\d{2}$/),
  }));
  const hours = s.hours == null ? null : s.hours.map(int);
  if (hours && hours.length !== 24) throw new Error('hours');
  if (!records.some(r => r.date.startsWith(String(s.year)))) throw new Error('year');
  return {schema: 'token-yearbook/1', year: s.year, records, hours, missing_sources: [], skipped_lines: {}};
}

async function create(request, env) {
  if (+request.headers.get('content-length') > 1_500_000) return fail(413, 'too big');
  let body;
  try { body = await request.json(); } catch { return fail(400, 'bad json'); }
  let summary;
  try { summary = clean(body.summary); } catch { return fail(400, 'bad summary'); }
  const theme = THEMES.includes(body.theme) ? body.theme : 'aura';
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body.card || '');
  if (!m) return fail(400, 'bad card');
  const card = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0));
  if (card.length > 600_000 || card[0] !== 0xFF || card[1] !== 0xD8) return fail(400, 'bad card');

  const now = Date.now();
  const ipHash = await sha256('token-yearbook|' + (request.headers.get('cf-connecting-ip') || ''));
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE ip_hash = ? AND created_at > ?')
    .bind(ipHash, now - 3600_000).first('n');
  if (recent >= PER_HOUR) return fail(429, 'too many');

  const id = random(8), key = random(24);
  await env.DB.prepare('INSERT INTO reports (id, summary, theme, card, key_hash, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, JSON.stringify(summary), theme, card, await sha256(key), ipHash, now).run();
  return json({id, key}, 201);
}

async function report(env, id) {
  return ID.test(id) ? env.DB.prepare('SELECT summary, theme, card, key_hash FROM reports WHERE id = ?').bind(id).first() : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (path === '/api/reports' && request.method === 'POST') return create(request, env);

    let m = /^\/api\/reports\/([^/]+)$/.exec(path);
    if (m) {
      const row = await report(env, m[1]);
      if (!row) return fail(404, 'not found');
      if (request.method === 'GET') return json({summary: JSON.parse(row.summary), theme: row.theme});
      if (request.method === 'DELETE') {
        if (await sha256(request.headers.get('x-delete-key') || '') !== row.key_hash) return fail(403, 'wrong key');
        await env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(m[1]).run();
        return new Response(null, {status: 204});
      }
      return fail(405, 'method');
    }

    m = /^\/r\/([^/]+)\/card\.jpg$/.exec(path);
    if (m) {
      const row = await report(env, m[1]);
      if (!row) return new Response('not found', {status: 404});
      return new Response(row.card, {headers: {'content-type': 'image/jpeg', 'cache-control': 'public, max-age=300'}});
    }

    m = /^\/r\/([^/]+)\/?$/.exec(path);
    if (m) {
      const row = await report(env, m[1]);
      const page = await env.ASSETS.fetch(new Request(new URL('/report', url)));
      if (!row) return new Response(await page.text(), {status: 404, headers: {'content-type': 'text/html; charset=utf-8'}});
      const card = `${url.origin}/r/${m[1]}/card.jpg`;
      const res = new HTMLRewriter()
        .on('meta[property="og:image"]', {element: e => e.setAttribute('content', card)})
        .on('meta[name="twitter:image"]', {element: e => e.setAttribute('content', card)})
        .on('meta[property="og:url"]', {element: e => e.setAttribute('content', url.origin + path)})
        .transform(page);
      return new Response(res.body, {headers: {'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=0, must-revalidate, no-transform'}});
    }
    return env.ASSETS.fetch(request);
  },
};

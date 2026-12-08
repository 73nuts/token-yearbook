// The website's yearbook maker. Everything happens in this tab: the worker reads the picked logs,
// stats.js (inside the page template) turns them into numbers, export.js turns pages into JPEGs.
// No request carries the visitor's data; the only fetches are this site's own static files.

const Yearbook = (() => {
  let template;
  const page = async () => template ??= await (await fetch('/app/page.html')).text();
  const json = v => JSON.stringify(v).replace(/</g, '\\u003c');

  // Every file under the dropped folders (drag and drop hands over entries, not files).
  async function filesFromDrop(items) {
    const out = [];
    const walk = async (entry, path) => {
      if (entry.isFile) {
        const f = await new Promise((ok, no) => entry.file(ok, no));
        f.relativePath = path + f.name;
        out.push(f);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        for (;;) {
          const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
          if (!batch.length) break;
          for (const e of batch) await walk(e, path + entry.name + '/');
        }
      }
    };
    for (const e of [...items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean)) await walk(e, '');
    return out;
  }

  // One reading session in one worker: add() each folder the visitor picks or drops (they queue up),
  // then finish() for the summary. add() resolves to the bytes read per tool from that pick.
  function session(year) {
    const w = new Worker('/app/collect-worker.js');
    let job = null, queue = Promise.resolve();
    w.onmessage = ({data}) => {
      if (data.found) job.found(data.found);
      if (data.progress !== undefined) job.progress(data.progress);
      if (data.added || data.summary) job.ok(data.added || data.summary);
    };
    w.onerror = e => job && job.no(e);
    const ask = (msg, {found = () => {}, progress = () => {}} = {}) =>
      queue = queue.catch(() => {}).then(() => new Promise((ok, no) => { job = {ok, no, found, progress}; w.postMessage(msg); }));
    return {add: (files, hooks) => ask({add: files.map(file => ({file, path: file.webkitRelativePath || file.relativePath || file.name})), year}, hooks), finish: () => ask({finish: true})};
  }

  async function shoot(html, height) {
    const f = document.createElement('iframe');
    f.style.cssText = `position:fixed;left:-12000px;top:0;width:1080px;height:${height}px;border:0;visibility:hidden`;
    f.srcdoc = html;
    document.body.append(f);
    await new Promise(ok => f.onload = ok);
    try { return await f.contentWindow.exportPages(); } finally { f.remove(); }
  }

  // -> {pages: [dataURL x 8-10], card: dataURL}
  async function draw(summary, theme, friend = null) {
    const html = (await page()).replace('/*SUMMARY*/null', json(summary)).replace('/*YEAR*/0', String(summary.year))
      .replace('/*FRIEND*/null', json(friend)).replace("/*THEME*/'aura'", json(theme));
    const pages = await shoot(html, 1350);
    const [card] = await shoot(html.replace('/*CARD*/false', 'true'), 1080);
    return {pages, card};
  }

  const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const blob = (canvas, q) => new Promise(ok => canvas.toBlob(ok, 'image/jpeg', q));

  // One tall JPEG of the nine pages, kept under 1 MB because chat apps recompress anything bigger.
  async function long(pages) {
    const ims = await Promise.all(pages.slice(0, 9).map(img));
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1350 * ims.length;
    ims.forEach((im, i) => c.getContext('2d').drawImage(im, 0, i * 1350));
    let b;
    for (const q of [.84, .78, .72, .66]) if ((b = await blob(c, q)).size < 1e6) break;
    return b;
  }

  // A plain (stored, uncompressed) zip: JPEGs do not shrink further anyway.
  async function zip(files) {
    const crcTable = Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    const crc = d => { let c = -1; for (const x of d) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
    const parts = [], dir = [];
    let offset = 0;
    for (const [name, data] of files) {
      const d = new Uint8Array(await (data instanceof Blob ? data : await (await fetch(data)).blob()).arrayBuffer());
      const n = new TextEncoder().encode(name), sum = crc(d);
      const head = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [14, sum, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2]]
        .forEach(([o, v, s]) => s === 4 ? head.setUint32(o, v, true) : head.setUint16(o, v, true));
      const cd = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [16, sum, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length, 2], [42, offset, 4]]
        .forEach(([o, v, s]) => s === 4 ? cd.setUint32(o, v, true) : cd.setUint16(o, v, true));
      parts.push(head, n, d);
      dir.push(cd, n);
      offset += 30 + n.length + d.length;
    }
    const size = dir.reduce((a, p) => a + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4]]
      .forEach(([o, v, s]) => s === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true));
    return new Blob([...parts, ...dir, end], {type: 'application/zip'});
  }

  function save(data, name) {
    const a = document.createElement('a');
    a.href = data instanceof Blob ? URL.createObjectURL(data) : data;
    a.download = name;
    a.click();
  }

  return {filesFromDrop, session, draw, long, zip, save, page, json};
})();

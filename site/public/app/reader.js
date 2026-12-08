// Full-screen reader: one yearbook page per screen, then an end screen with save and share.
// The pages are the live template (HTML, not pictures), scaled to fit the window, so they stay
// sharp on any screen. Modes: 'own' (just read from this computer), 'demo' (the made-up reader),
// 'shared' (opened from a /r/<id> link).

const Reader = (() => {
  const THEMES = [['aura', '黑底流光'], ['sunset', '落日'], ['candy', '糖果'], ['garden', '花园'], ['sky', '气球'], ['citrus', '柑橘'], ['vinyl', '唱片']];
  const css = `
.rd{position:fixed;inset:0;z-index:50;display:grid;grid-template-rows:auto auto 1fr auto;background:var(--rbg);color:var(--rfg);
  font-family:'Noto Serif SC','Songti SC',serif;transition:background .5s,color .5s;overscroll-behavior:contain}
.rd[hidden],.rd [hidden]{display:none!important}
.rd button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
.rd-top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:calc(14px + env(safe-area-inset-top,0px)) clamp(16px,4vw,48px) 10px}
.rd-logo{font:900 22px/1 'Gloock','Noto Serif SC',serif;letter-spacing:-.01em;white-space:nowrap;text-decoration:none;color:inherit}
.rd-label{font-size:14px;letter-spacing:.14em;opacity:.75;text-align:center;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rd-tools{display:flex;gap:6px;align-items:center}
.rd-tools button{font-size:14px;padding:7px 12px;border:1px solid color-mix(in srgb,var(--rfg) 30%,transparent);border-radius:999px}
.rd-tools button:hover{border-color:var(--rfg)}
.rd-dots{display:flex;gap:6px;padding:0 clamp(16px,4vw,48px) 6px}
.rd-dots button{flex:1;height:14px;position:relative}
.rd-dots button::after{content:'';position:absolute;left:0;right:0;top:6px;height:2px;background:color-mix(in srgb,var(--rfg) 22%,transparent);border-radius:2px;transition:background .3s}
.rd-dots button.on::after{background:var(--rfg)}
.rd-stage{position:relative;min-height:0;display:grid;place-items:center;overflow:hidden}
.rd-clip{position:relative;overflow:hidden;box-shadow:0 30px 80px -40px rgba(0,0,0,.55);transition:opacity .3s}
.rd-clip iframe{position:absolute;left:0;top:0;width:1080px;border:0;transform-origin:0 0;transition:transform .65s cubic-bezier(.2,.75,.15,1)}
.rd-hit{position:absolute;inset:0;cursor:pointer}
.rd-end{position:absolute;inset:0;overflow:auto;display:none;padding:12px clamp(16px,4vw,48px) 24px}
.rd.at-end .rd-end{display:block}.rd.at-end .rd-clip{opacity:0;pointer-events:none}
.rd-endin{max-width:1040px;margin:0 auto;display:grid;grid-template-columns:minmax(0,460px) 1fr;gap:clamp(28px,5vw,72px);align-items:center;min-height:100%}
.rd-fan{position:relative;width:100%;aspect-ratio:1/1.06;animation:rd-bob 6s ease-in-out infinite}
.rd-fan img{position:absolute;display:block;border-radius:10px;box-shadow:0 30px 70px -28px rgba(0,0,0,.6),0 0 0 1px color-mix(in srgb,var(--rfg) 16%,transparent);transition:transform .9s cubic-bezier(.2,.75,.15,1),opacity .6s}
.rd-fan .pg{width:52%;aspect-ratio:4/5;top:0;opacity:0}
.rd-fan .pg.l{left:4%;transform:translate(30%,18%) rotate(0)}.rd-fan .pg.r{right:4%;transform:translate(-30%,18%) rotate(0)}
.rd-fan.in .pg{opacity:1}.rd-fan.in .pg.l{transform:rotate(-9deg)}.rd-fan.in .pg.r{transform:rotate(8deg)}
.rd-fan .cd{width:74%;aspect-ratio:1;left:13%;bottom:0;transform:scale(.94);opacity:0}
.rd-fan.in .cd{transform:rotate(-2deg);opacity:1}
.rd-wait{position:absolute;inset:0;display:grid;place-items:center;font-size:14px;opacity:.7}
@keyframes rd-bob{50%{transform:translateY(-10px)}}
@media (prefers-reduced-motion:reduce){.rd-fan{animation:none}}
.rd-end h2{font-weight:500;font-size:clamp(34px,4.6vw,60px);line-height:1.18;letter-spacing:-.01em;margin-bottom:16px}
.rd-end p{font-size:16px;line-height:1.8;opacity:.82;max-width:30em}
.rd-acts{display:flex;flex-wrap:wrap;gap:10px;margin-top:26px;align-items:center}
.rd-acts button,.rd-acts a{border:1px solid color-mix(in srgb,var(--rfg) 40%,transparent);border-radius:999px;padding:11px 20px;font-size:15px;text-decoration:none;color:inherit;transition:border-color .2s,transform .2s}
.rd-acts button:hover,.rd-acts a:hover{border-color:var(--rfg);transform:translateY(-1px)}
.rd-acts .main{background:var(--rfg);color:var(--rbg);border-color:var(--rfg);padding:15px 30px;font-size:17px;font-weight:700;flex-basis:auto}
.rd-acts i{flex-basis:100%;height:0}
.rd-link{margin-top:18px;display:none;gap:8px;align-items:center;flex-wrap:wrap}
.rd-link.show{display:flex}
.rd-link input{flex:1;min-width:220px;font:14px ui-monospace,Menlo,monospace;padding:12px 18px;border:1px solid color-mix(in srgb,var(--rfg) 40%,transparent);border-radius:999px;background:color-mix(in srgb,var(--rfg) 8%,transparent);color:inherit}
.rd-link button{border:1px solid var(--rfg)!important;border-radius:999px;padding:11px 20px;font-size:15px}
.rd-small{font-size:13px;opacity:.7;margin-top:14px}
.rd-small button{text-decoration:underline;font-size:13px}
.rd-foot{display:flex;align-items:center;gap:18px;padding:10px clamp(16px,4vw,48px) calc(16px + env(safe-area-inset-bottom,0px))}
.rd-count{font:400 26px/1 'Instrument Serif',serif;letter-spacing:.04em;white-space:nowrap}
.rd-range{font-size:13px;opacity:.7;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rd-prev{width:52px;height:52px;border-radius:50%;border:1px solid color-mix(in srgb,var(--rfg) 35%,transparent)!important;font-size:20px!important}
.rd-next{height:52px;padding:0 30px;border-radius:999px;background:var(--rfg)!important;color:var(--rbg)!important;font-size:17px!important;font-weight:700;white-space:nowrap}
.rd-menu{position:absolute;right:clamp(16px,4vw,48px);top:58px;background:var(--rbg);border:1px solid var(--rfg);padding:6px;display:grid;z-index:2;box-shadow:0 20px 40px -20px rgba(0,0,0,.5)}
.rd-menu button{text-align:left;padding:8px 14px;font:italic 20px 'Instrument Serif',serif}
.rd-menu button small{font:13px 'Noto Serif SC',serif;margin-left:6px;opacity:.7}
.rd-menu button[aria-current=true]{text-decoration:underline}
.rd-busy{position:absolute;inset:0;display:grid;place-items:center;font-size:15px;opacity:.75}
@media (max-width:700px){.rd-top{flex-wrap:wrap;row-gap:6px}.rd-label{order:3;flex-basis:100%;text-align:left;font-size:12px;letter-spacing:.08em}.rd-tools button{padding:6px 9px;font-size:13px}.rd-range{display:none}.rd-endin{grid-template-columns:1fr;gap:22px;padding-top:6px}.rd-fan{max-width:300px;margin:0 auto}
  .rd-prev{width:46px;height:46px}.rd-next{height:46px;padding:0 24px}.rd-count{font-size:22px}}
`;
  let root, frame, clip, dots, state, pages = 0, at = 0, lock = 0, exportCache = {}, onClose = null;
  const $ = s => root.querySelector(s);
  const keys = () => { try { return JSON.parse(localStorage.getItem('token-yearbook-links') || '{}'); } catch { return {}; } };
  const saveKeys = k => { try { localStorage.setItem('token-yearbook-links', JSON.stringify(k)); } catch {} };

  function build() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    root = document.createElement('div');
    root.className = 'rd';
    root.setAttribute('role', 'dialog');
    root.innerHTML = `
<header class="rd-top"><a class="rd-logo" href="/">Token 时报</a><span class="rd-label"></span>
  <div class="rd-tools"><button data-a="menu">换样式</button><button data-a="end">分享</button><button data-a="close" aria-label="关闭">✕</button></div></header>
<nav class="rd-dots"></nav>
<main class="rd-stage"><div class="rd-clip"><iframe title="年度报告" scrolling="no"></iframe><div class="rd-hit"></div></div>
  <div class="rd-busy">正在排版……</div><section class="rd-end"></section></main>
<footer class="rd-foot"><span class="rd-count"></span><span class="rd-range"></span><button class="rd-prev" data-a="prev" aria-label="上一版">←</button><button class="rd-next" data-a="next">继续 →</button></footer>
<div class="rd-menu" hidden>${THEMES.map(([t, zh]) => `<button data-t="${t}">${t[0].toUpperCase() + t.slice(1)}<small>${zh}</small></button>`).join('')}</div>`;
    document.body.append(root);
    frame = $('iframe'); clip = $('.rd-clip'); dots = $('.rd-dots');
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-a],[data-t],[data-go]');
      if (!b) return;
      if (b.dataset.t) { $('.rd-menu').hidden = true; return setTheme(b.dataset.t); }
      if (b.dataset.go) return go(+b.dataset.go);
      ({menu: () => $('.rd-menu').hidden = !$('.rd-menu').hidden, end: () => at === pages ? shareHere(b) : go(pages), close, prev: () => go(at - 1), next: () => at >= pages ? close() : go(at + 1)})[b.dataset.a]?.();
    });
    $('.rd-hit').addEventListener('click', e => { const r = clip.getBoundingClientRect(); go(at + (e.clientX - r.left < r.width / 3 ? -1 : 1)); });
    root.addEventListener('wheel', e => {
      if (root.classList.contains('at-end') && e.target.closest('.rd-end')?.scrollHeight > e.target.closest('.rd-end')?.clientHeight) return;
      e.preventDefault();
      if (Date.now() < lock || Math.abs(e.deltaY) < 12) return;
      lock = Date.now() + 750;
      go(at + Math.sign(e.deltaY));
    }, {passive: false});
    let t0;
    root.addEventListener('touchstart', e => t0 = [e.touches[0].clientX, e.touches[0].clientY], {passive: true});
    root.addEventListener('touchend', e => {
      if (!t0) return;
      const dx = e.changedTouches[0].clientX - t0[0], dy = e.changedTouches[0].clientY - t0[1];
      const d = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      if (Math.abs(d) > 45 && !(root.classList.contains('at-end') && Math.abs(dy) > Math.abs(dx))) go(at + (d < 0 ? 1 : -1));
      t0 = null;
    });
    addEventListener('keydown', e => {
      if (!root.isConnected || root.hidden || e.target.matches?.('input')) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(at + 1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); go(at - 1); }
      else if (e.key === 'Escape') close();
    });
    addEventListener('resize', fit);
  }

  function fit() {
    if (!root || root.hidden) return;
    const st = $('.rd-stage').getBoundingClientRect();
    const s = Math.min((st.width - 24) / 1080, (st.height - 16) / 1350);
    clip.style.width = `${1080 * s}px`; clip.style.height = `${1350 * s}px`;
    frame.style.transform = `scale(${s}) translateY(${-at * 1350}px)`;
  }

  function go(i) {
    i = Math.max(0, Math.min(pages, i));
    at = i;
    root.classList.toggle('at-end', at === pages);
    dots.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k <= at));
    $('.rd-count').textContent = at < pages ? `${String(at + 1).padStart(2, '0')} / ${String(pages).padStart(2, '0')}` : '完';
    $('.rd-prev').style.visibility = at ? 'visible' : 'hidden';
    $('.rd-next').textContent = at < pages - 1 ? '继续 →' : at === pages - 1 ? '收尾 →' : (state.mode === 'shared' ? '回到首页' : '合上');
    if (at < pages) frame.style.transform = frame.style.transform.replace(/translateY\([^)]*\)/, `translateY(${-at * 1350}px)`);
    else end();
  }

  const html = (theme, card) => Yearbook.page().then(t => t.replace('/*SUMMARY*/null', Yearbook.json(state.summary))
    .replace('/*YEAR*/0', String(state.summary.year)).replace('/*FRIEND*/null', Yearbook.json(state.friend))
    .replace("/*THEME*/'aura'", JSON.stringify(theme)).replace('/*CARD*/false', String(!!card)));

  async function setTheme(theme) {
    state.theme = theme;
    root.querySelectorAll('.rd-menu button').forEach(b => b.setAttribute('aria-current', b.dataset.t === theme));
    $('.rd-busy').hidden = false; clip.style.opacity = 0;
    frame.srcdoc = await html(theme);
    await new Promise(ok => frame.onload = ok);
    await frame.contentDocument.fonts.ready;
    const cs = getComputedStyle(frame.contentDocument.body);
    root.style.setProperty('--rbg', cs.backgroundColor);
    root.style.setProperty('--rfg', cs.color);
    pages = frame.contentDocument.querySelectorAll('section.p').length;
    frame.style.height = `${pages * 1350}px`;
    dots.innerHTML = Array.from({length: pages + 1}, (_, k) => `<button data-go="${k}" aria-label="${k < pages ? `第 ${k + 1} 版` : '收尾'}"></button>`).join('');
    $('.rd-busy').hidden = true; clip.style.opacity = '';
    fit(); go(Math.min(at, pages));
    if (root.classList.contains('at-end')) end();
  }

  // Pictures for saving and sharing, drawn once per theme.
  const pictures = () => exportCache[state.theme] ??= Yearbook.draw(state.summary, state.theme, state.friend);

  function end() {
    const m = state.mode, k = keys();
    const linkId = state.id || state.sharedId;
    $('.rd-end').innerHTML = `<div class="rd-endin">
  <div class="rd-fan"><div class="rd-wait">正在出图……</div></div>
  <div>
    <h2>${m === 'shared' ? `这是 TA 的 ${state.summary.year}。<br>你的呢？` : m === 'demo' ? '这份是示例。<br>你的是什么颜色？' : '出片了。<br>晒不晒，你定。'}</h2>
    <p>${m === 'own' ? '九张图排好了，存下来发朋友圈正好一个九宫格。也可以生成一个专属链接，朋友点开就是这份全屏的。' : m === 'demo' ? '选一下你电脑里的日志文件夹，三十秒出你自己的。只在你的浏览器里算，什么都不上传。' : '用电脑打开 tokens.fatecandle.com，选一下日志文件夹，三十秒出你自己的。'}</p>
    <div class="rd-acts">
      ${m === 'own' ? `<button class="main" data-x="share">${state.link ? '链接已生成' : '生成我的专属链接'}</button>` : ''}
      ${m === 'shared' || m === 'demo' ? `<a class="main" href="/${m === 'demo' ? '#make' : ''}" data-x="mine">${m === 'demo' ? '生成我自己的' : '我也要一份'}</a>` : ''}
      <i></i><button data-x="zip">下载全部图片</button><button data-x="long">只要长图</button><button data-x="card">方形小卡</button>
    </div>
    <div class="rd-link"><input readonly aria-label="专属链接"><button data-x="copy">复制</button></div>
    ${m === 'own' ? `<p class="rd-small">和朋友比：<button data-x="json">存下我的数字</button> 发给 TA，再 <button data-x="vs">导入 TA 的数字</button>，会多出一页对比。</p><input type="file" accept=".json,application/json" hidden data-x="vsfile">` : ''}
    <p class="rd-small" data-x="note">${linkId && k[linkId] ? `这个链接是你生成的。<button data-x="delete">删除这个链接</button>` : ''}</p>
  </div></div>`;
    if (state.link) showLink(state.link);
    const theme = state.theme;
    pictures().then(r => {   // two pages fanned out behind the square card
      const f = $('.rd-fan'), last = Math.min(r.pages.length, 9) - 1;
      if (!f || theme !== state.theme) return;
      f.innerHTML = `<img class="pg l" src="${r.pages[0]}" alt=""><img class="pg r" src="${r.pages[last]}" alt=""><img class="cd" src="${r.card}" alt="方形小卡">`;
      requestAnimationFrame(() => requestAnimationFrame(() => f.classList.add('in')));
    });
    const x = n => $(`[data-x="${n}"]`);
    const name = ext => `token-${state.summary.year}-${state.theme}${ext}`;
    x('zip').onclick = async () => {
      const r = await pictures(), long = await Yearbook.long(r.pages);
      Yearbook.save(await Yearbook.zip(r.pages.map((p, i) => [i < 9 ? `0${i + 1}.jpg` : 'vs.jpg', p]).concat([['card.jpg', r.card], ['long.jpg', long]])), name('.zip'));
    };
    x('long').onclick = async () => Yearbook.save(await Yearbook.long((await pictures()).pages), name('-long.jpg'));
    x('card').onclick = async () => Yearbook.save((await pictures()).card, name('-card.jpg'));
    if (x('mine') && m === 'demo' && location.pathname === '/') x('mine').onclick = e => { e.preventDefault(); close(); document.getElementById('box')?.scrollIntoView({block: 'center'}); };
    if (x('share')) x('share').onclick = share;
    if (x('copy')) x('copy').onclick = () => navigator.clipboard.writeText(state.link).then(() => { x('copy').textContent = '已复制'; setTimeout(() => x('copy').textContent = '复制', 1400); });
    if (x('delete')) x('delete').onclick = remove;
    if (x('json')) x('json').onclick = () => Yearbook.save(new Blob([JSON.stringify(state.summary)], {type: 'application/json'}), `my-tokens-${state.summary.year}.json`);
    if (x('vs')) {
      x('vs').onclick = () => x('vsfile').click();
      x('vsfile').onchange = async () => {
        try {
          const f = JSON.parse(await x('vsfile').files[0].text());
          if (!f.records.some(r => r.date.startsWith(String(state.summary.year)))) throw new Error();
          state.friend = f; exportCache = {}; at = pages;
          await setTheme(state.theme);
          go(pages - 1);
        } catch { x('note').textContent = `这个文件不是 ${state.summary.year} 年的 Token 时报数字文件。`; }
      };
    }
  }

  function showLink(link) {
    const box = $('.rd-link');
    if (!box) return;
    box.classList.add('show');
    box.querySelector('input').value = link;
  }

  // The top "分享" button pressed on the end screen itself: copy the link if there is one,
  // otherwise point at the button that makes one.
  function shareHere(b) {
    const link = state.link || (state.mode === 'shared' ? location.href.split('#')[0] : null);
    if (!link) return $('.rd-acts .main').animate([{transform: 'scale(1)'}, {transform: 'scale(1.07)'}, {transform: 'scale(1)'}], {duration: 420, iterations: 2});
    showLink(link);
    navigator.clipboard.writeText(link).then(() => { b.textContent = '链接已复制'; setTimeout(() => b.textContent = '分享', 1400); });
  }

  async function share() {
    const b = $('[data-x="share"]');
    if (state.link) return showLink(state.link);
    b.textContent = '正在生成……'; b.disabled = true;
    try {
      const r = await pictures();
      const res = await fetch('/api/reports', {method: 'POST', headers: {'content-type': 'application/json'},
        body: JSON.stringify({summary: state.summary, theme: state.theme, card: r.card})});
      if (!res.ok) throw new Error(res.status === 429 ? '这一小时生成的链接太多了，过一会儿再试。' : '生成失败，过一会儿再试。');
      const {id, key} = await res.json();
      const k = keys(); k[id] = key; saveKeys(k);
      state.sharedId = id;
      state.link = `${location.origin}/r/${id}`;
      b.textContent = '链接已生成';
      showLink(state.link);
      $('[data-x="note"]').innerHTML = `上传的只有日期、钟点、模型和 Token 数，以及这张小卡。<button data-x="delete">删除这个链接</button>`;
      $('[data-x="delete"]').onclick = remove;
      if (navigator.share && matchMedia('(hover: none)').matches) navigator.share({url: state.link, title: 'Token 时报 · 我的年度报告'}).catch(() => {});
    } catch (e) { b.textContent = '生成我的专属链接'; b.disabled = false; $('[data-x="note"]').textContent = e.message; }
  }

  async function remove() {
    const id = state.id || state.sharedId, key = keys()[id];
    const res = await fetch(`/api/reports/${id}`, {method: 'DELETE', headers: {'x-delete-key': key}});
    if (res.status === 204 || res.status === 404) {
      const k = keys(); delete k[id]; saveKeys(k);
      state.link = null; state.sharedId = null;
      $('[data-x="note"]').textContent = '链接已删除，现在点开会是「找不到这份报告」。';
      $('.rd-link')?.classList.remove('show');
      const b = $('[data-x="share"]'); if (b) { b.textContent = '生成我的专属链接'; b.disabled = false; }
    } else $('[data-x="note"]').textContent = '删除失败，过一会儿再试。';
  }

  function close() {
    if (state.mode === 'shared') { location.href = '/'; return; }
    root.hidden = true;
    document.documentElement.style.overflow = '';
    onClose && onClose();
  }

  // opts: {summary, mode, theme?, friend?, id?, onClose?}
  async function open(opts) {
    if (!root) build();
    state = {theme: 'aura', friend: null, ...opts};
    onClose = opts.onClose; exportCache = {}; at = 0;
    root.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    const y = state.summary.year;
    $('.rd-label').textContent = {own: `你的 ${y} 年度报告`, demo: '示例 · 虚构读者', shared: `一位读者的 ${y} 年度报告`}[state.mode];
    $('[data-a="close"]').hidden = state.mode === 'shared';
    if (state.mode === 'shared' && keys()[state.id]) state.link = location.href.split('#')[0];
    const days = state.summary.records.filter(r => r.date.startsWith(String(y))).map(r => r.date).sort();
    $('.rd-range').textContent = `${days[0]} — ${days[days.length - 1]}`;
    if (!THEMES.some(([t]) => t === state.theme)) state.theme = 'aura';   // a link saved in a style that no longer exists
    await setTheme(state.theme);
    go(0);
  }

  return {open};
})();

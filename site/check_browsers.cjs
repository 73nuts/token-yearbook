// Walk the website in Safari's engine, Firefox and Chromium and fail on the first broken step.
//
//   cd site && npx wrangler@4 dev --local --port 8811      (in another terminal; stop it afterwards)
//   node site/check_browsers.cjs [webkit firefox chromium]
//
// Needs Playwright with its browsers installed. If `require('playwright')` does not resolve from
// here, point PLAYWRIGHT at the package folder. The logs it feeds the page are made up from the
// demo reader, so no real usage is read; the link it makes lives in the local database only.
// Pictures land in a temp folder that is printed at the end: look at them, a passing run does not
// prove a page looks right.
const fs = require('fs'), os = require('os'), path = require('path');
const pw = require(process.env.PLAYWRIGHT || 'playwright');

const BASE = process.env.BASE || 'http://localhost:8811';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'token-check-'));
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, 'public/app/demo.json'), 'utf8'));

// One Claude Code line per demo record, plus a line that cannot be read (it must be skipped, not fatal).
const logs = path.join(out, 'logs/projects/demo');
fs.mkdirSync(logs, {recursive: true});
fs.writeFileSync(path.join(logs, 'session.jsonl'), demo.records.map((r, i) => JSON.stringify({
  type: 'assistant', timestamp: `${r.date}T${r.latest_time || '12:00'}:00+08:00`, requestId: `r${i}`,
  message: {id: `m${i}`, model: r.model, usage: {input_tokens: r.input_tokens, output_tokens: r.output_tokens,
    cache_read_input_tokens: r.cache_read_tokens, cache_creation_input_tokens: r.cache_creation_tokens}},
})).join('\n') + '\n{broken "usage" "assistant" 2026\n');
// A lighter friend, for the comparison page.
const friend = path.join(out, 'friend.json');
fs.writeFileSync(friend, JSON.stringify({...demo, records: demo.records.filter((_, i) => i % 3).map(r =>
  ({...r, ...Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, Math.trunc(v * .4)]))}))}));

async function walk(engine) {
  const browser = await pw[engine].launch();
  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, acceptDownloads: true, timezoneId: 'Asia/Shanghai'});
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const shot = name => page.screenshot({path: path.join(out, `${engine}-${name}.png`)});
  const save = async (button, name) => {
    const [d] = await Promise.all([page.waitForEvent('download', {timeout: 120000}), page.click(button)]);
    await d.saveAs(path.join(out, `${engine}-${name}`));
    return fs.statSync(path.join(out, `${engine}-${name}`)).size + ' bytes';
  };
  const toEnd = async () => {
    await page.evaluate(() => document.querySelector('.rd-tools [data-a="end"]').click());
    await page.waitForFunction(() => document.querySelector('.rd-fan.in'), null, {timeout: 60000});
  };
  let link, failed = 0;
  const steps = [
    ['首页打开', async () => { await page.goto(BASE + '/'); await page.waitForTimeout(3000); await shot('home'); }],
    ['选文件夹读日志', async () => {
      // two picks into the sheet: the made-up Claude Code logs, then the Kimi Code fixture
      await page.click('#go');
      await page.setInputFiles('#pick', path.join(out, 'logs/projects'));
      await page.waitForSelector('.tool.got[data-s="claude"]', {timeout: 60000});
      await page.setInputFiles('#pick', path.join(__dirname, 'fixtures/home/.kimi-code/sessions'));
      await page.waitForSelector('.tool.got[data-s="kimi"]', {timeout: 60000});
      await shot('sheet');
      await page.click('#make');
      await page.waitForFunction(() => { const r = document.querySelector('.rd'); return r && !r.hidden; }, null, {timeout: 60000});
      await page.waitForTimeout(3000);
      return page.evaluate(() => document.querySelector('.rd-label').textContent);
    }],
    ['翻页', async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(700); } await shot('page4'); }],
    ['换样式', async () => { await page.evaluate(() => document.querySelector('.rd-menu button[data-t="vinyl"]').click()); await page.waitForTimeout(3000); }],
    ['收尾页出图', async () => { const t = Date.now(); await toEnd(); await page.waitForTimeout(1200); await shot('end'); return `${Date.now() - t - 1200} ms`; }],
    ['下载小卡', () => save('[data-x="card"]', 'card.jpg')],
    ['下载全部图片', () => save('[data-x="zip"]', 'all.zip')],
    ['生成专属链接', async () => { await page.click('[data-x="share"]'); await page.waitForSelector('.rd-link.show', {timeout: 60000}); return link = await page.inputValue('.rd-link input'); }],
    ['导入朋友数字', async () => {
      await page.setInputFiles('[data-x="vsfile"]', friend);
      await page.waitForTimeout(5000);
      await shot('vs');
      const label = await page.evaluate(() => document.querySelector('[data-x="share"]')?.textContent);
      if (label !== '链接已生成') throw new Error('share button says: ' + label);
    }],
    ['别人打开链接', async () => {
      const other = await ctx.newPage();
      await other.goto(link); await other.waitForTimeout(5000);
      const label = await other.evaluate(() => document.querySelector('.rd-label')?.textContent);
      await other.close();
      if (!/一位读者/.test(label || '')) throw new Error('label: ' + label);
    }],
    ['删除链接', async () => {
      await toEnd();
      await page.click('[data-x="delete"]'); await page.waitForTimeout(2000);
      const status = (await page.request.get(link.replace('/r/', '/api/reports/'))).status();
      if (status !== 404) throw new Error('report still answers ' + status);
    }],
  ];
  for (const [name, run] of steps) {
    try { console.log(engine, 'OK  ', name, await run() ?? ''); }
    catch (e) { failed++; console.log(engine, 'FAIL', name, String(e.message).split('\n')[0].slice(0, 200)); }
  }
  if (errors.length) { failed++; console.log(engine, 'FAIL', '页面报错', JSON.stringify([...new Set(errors)].slice(0, 5))); }
  await browser.close();
  return failed;
}

(async () => {
  let failed = 0;
  for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['webkit', 'firefox', 'chromium']) failed += await walk(engine);
  console.log(failed ? `${failed} 处没过` : '全部通过', '— 截图和下载的图在', out);
  process.exit(failed ? 1 : 0);
})();

// Runs inside the yearbook page (one iframe per theme): turn each 1080x1350 page into a JPEG.
// Only the font slices whose characters appear on the page are inlined, so a page carries a few
// hundred KB of fonts instead of all of them.
const ranges = r => (r || 'U+0-10FFFF').split(',').map(s => {
  const [a, b] = s.trim().slice(2).split('-');
  return [parseInt(a.replace(/\?/g, '0'), 16), parseInt((b || a).replace(/\?/g, 'F'), 16)];
});
const dataUrl = async url => {
  const blob = await (await fetch(url)).blob();
  return new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
};
let fontCSS;
async function fonts() {
  const used = new Set([...document.body.textContent].map(c => c.codePointAt(0)));
  const rules = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => r instanceof CSSFontFaceRule)
    .filter(r => ranges(r.style.getPropertyValue('unicode-range')).some(([a, b]) => [...used].some(c => c >= a && c <= b)));
  const css = await Promise.all(rules.map(async r => {
    const url = r.cssText.match(/url\("?([^")]+)"?\)/)[1];
    return r.cssText.replace(/url\([^)]+\)/, `url(${await dataUrl(url)})`);
  }));
  return css.join('\n');
}
// Newer Safari lists corner-*-shape among the computed properties, and copying those onto an
// element wipes its border-radius (circles come out square). Nothing here uses them: leave them out.
const props = [...getComputedStyle(document.documentElement)].filter(n => !/^corner-/.test(n));
window.exportPages = async () => {
  await document.fonts.ready;
  fontCSS ??= await fonts();
  const out = [];
  for (const el of document.querySelectorAll('section.p')) {
    out.push(await htmlToImage.toJpeg(el, {pixelRatio: 1, quality: .92, fontEmbedCSS: fontCSS, includeStyleProperties: props, width: 1080, height: el.offsetHeight}));
  }
  return out;
};

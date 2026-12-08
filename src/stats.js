// Turn a usage summary (date, source, model, token counts) into the yearbook's numbers.
// The one copy of this logic: the command line inlines it into the page it screenshots, and the
// website runs it in the visitor's browser.
//
// Input: {records: [{date, source, model?, latest_time?, input_tokens, output_tokens,
// cache_read_tokens, cache_creation_tokens, provider_total_tokens}], hours?: [24]}.

// USD per million tokens: input, output, cache read, cache write.
// Anthropic list prices (2026-11); cache read/write follow the 0.1x / 1.25x input rule
// unless the price sheet names a different cache-read price.
const PRICES = {
  'claude-fable-5-2': [8, 40, .20, 10],
  'claude-fable-5-1': [10, 50, 1, 12.5],
  'claude-fable-5': [10, 50, 1, 12.5],
  'claude-opus-5-5': [4, 20, .20, 5],
  'claude-opus-5': [5, 25, .5, 6.25],
  'claude-opus-4-8': [5, 25, .5, 6.25],
  'claude-opus-4-7': [5, 25, .5, 6.25],
  'claude-opus-4-6': [5, 25, .5, 6.25],
  'claude-sonnet-5-5': [2, 10, .10, 2.5],
  'claude-sonnet-5': [2, 10, .2, 2.5],
  'claude-sonnet-4-6': [3, 15, .3, 3.75],
  'claude-haiku-5-5': [.1, .5, .01, .125],
  'claude-haiku-4-5': [1, 5, .1, 1.25],
};
const TOOL_NAMES = {claude: 'Claude Code', codex: 'Codex', cowork: 'Claude Cowork', gemini: 'Gemini CLI',
  kimi: 'Kimi Code', opencode: 'OpenCode', openclaw: 'OpenClaw'};
const PARTS = ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens'];

// claude-haiku-4-5-20251001 -> claude-haiku-4-5
const modelId = raw => (raw || '').replace(/-\d{8}$/, '');

function modelName(raw) {
  raw = modelId(raw);
  if (!raw) return '未标注';
  if (raw.startsWith('claude-')) {
    const [family, ...v] = raw.slice(7).split('-');
    return family[0].toUpperCase() + family.slice(1) + ' ' + v.join('.');
  }
  if (raw.startsWith('gpt-')) return 'GPT-' + raw.slice(4);
  // gemini-2.5-flash -> Gemini 2.5 Flash; 'gemini' when the line names no model
  if (raw.startsWith('gemini')) return raw.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  // Kimi Code writes kimi-code/k3; the collector keeps k3 (or 'kimi' when the line names no model)
  if (/^k\d/.test(raw)) return 'Kimi ' + raw.toUpperCase();
  return raw === 'kimi' ? 'Kimi' : raw;
}

function cost(r) {
  const p = PRICES[modelId(r.model)];
  return p ? PARTS.reduce((s, k, i) => s + r[k] * p[i], 0) / 1e6 : null;
}

// Minutes after midnight, with 00:00-05:59 counted as the same night (24:00-29:59).
function nightMinutes(hhmm) {
  const h = +hhmm.slice(0, 2);
  return (h < 6 ? h + 24 : h) * 60 + +hhmm.slice(3, 5);
}

const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
const dayNo = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
const isoOf = n => new Date(n * 864e5).toISOString().slice(0, 10);

function buildYear(summary, year) {
  const rows = summary.records.filter(r => r.date.startsWith(String(year)) && r.period !== 'year');
  if (!rows.length) throw new Error(`${year} 年没有用量`);
  const daily = new Map(), dailyCost = new Map(), monthly = new Map(), models = new Map(),
    modelCost = new Map(), tools = new Map(), parts = new Map(), unpriced = new Set();
  let latest = null;  // [night minutes, date, time, source]
  for (const r of rows) {
    const t = r.provider_total_tokens, name = modelName(r.model);
    add(daily, r.date, t);
    add(monthly, +r.date.slice(5, 7), t);
    add(models, name, t);
    add(tools, TOOL_NAMES[r.source] || r.source, t);
    for (const k of PARTS) add(parts, k, r[k]);
    const c = cost(r);
    if (c === null) unpriced.add(name);
    else { add(dailyCost, r.date, c); add(modelCost, name, c); }
    if (r.latest_time) {
      const m = nightMinutes(r.latest_time);
      if (!latest || m > latest[0] || (m === latest[0] && r.date > latest[1])) latest = [m, r.date, r.latest_time, r.source];
    }
  }

  const days = [...daily.keys()].filter(d => daily.get(d)).sort();
  let run = 1, best = 1, bestEnd = days[0];
  for (let i = 1; i < days.length; i++) {
    run = dayNo(days[i]) - dayNo(days[i - 1]) === 1 ? run + 1 : 1;
    if (run > best) { best = run; bestEnd = days[i]; }
  }
  const peak = days.reduce((a, d) => daily.get(d) > daily.get(a) ? d : a);
  const total = [...daily.values()].reduce((a, b) => a + b, 0);
  const rank = m => [...m].sort((a, b) => b[1] - a[1]).map(([name, tokens]) => ({name, tokens, share: tokens / total}));
  const cacheShare = total ? parts.get('cache_read_tokens') / total : 0;
  const hours = summary.hours || null;
  const hoursSum = hours ? hours.reduce((a, b) => a + b, 0) : 0;
  const night = hoursSum ? hours.slice(0, 6).reduce((a, b) => a + b, 0) / hoursSum : null;
  const ranked = rank(models);
  return {
    year,
    total,
    parts: Object.fromEntries(parts),
    cache_share: cacheShare,
    cost: [...dailyCost.values()].reduce((a, b) => a + b, 0),
    unpriced: [...unpriced].sort(),
    first: days[0], last: days[days.length - 1],
    active_days: days.length,
    streak: {days: best, start: isoOf(dayNo(bestEnd) - best + 1), end: bestEnd},
    peak: {date: peak, tokens: daily.get(peak), cost: dailyCost.get(peak) || 0},
    latest: latest && {date: latest[1], time: latest[2], tool: TOOL_NAMES[latest[3]] || latest[3]},
    monthly: Array.from({length: 12}, (_, m) => monthly.get(m + 1) || 0),
    daily: Object.fromEntries(daily),
    models: ranked,
    model_cost: Object.fromEntries(modelCost),
    tools: rank(tools),
    hours,
    night,
    colour: colour(best, latest && latest[2], days.length, total, daily.get(peak), cacheShare, ranked[0], night),
  };
}

// The closing page, after NetEase's "music colour + a prophecy": a colour everyone is glad to own.
// Three rare colours come first, each behind a rule printed on the page; otherwise one of six,
// picked by when you work (night or day) and how (long streaks, big bursts, or steady).
// Each colour is a pair (hex -> hex2) so pages can draw it as light, plus a nickname people will
// want to claim: [id, name, latin, hex, hex2, nickname, (rule,) line, prophecy].
const RARE = [
  ['aurora', '极光紫', 'Aurora', '#9B6BFF', '#2FE6C8', '日更之神', '连续用满 100 天',
    '一百多天没断更。别人靠灵感，你靠惯性。', '2027 年，你的惯性会被人叫作天赋。'],
  ['deep', '深空蓝', 'Deep Space', '#3B34C9', '#9D7BFF', '凌晨四点的主人', '三成以上的 Token 用在凌晨 0 点到 6 点',
    '你的一年，有 {night}% 发生在凌晨。太阳归别人，夜归你。', '2027 年，你在凌晨写下的东西，会在白天发光。'],
  ['gold', '鎏金', 'Liquid Gold', '#FFD98A', '#D08A1E', '百亿俱乐部', '一年用满 100 亿 Token',
    '这一年烧掉 {total} Token。量大，管饱，还在涨。', '2027 年，烧出去的每个 Token，都会连本带利回来。'],
];
const COMMON = {
  'night long': ['dawn', '破晓蓝', 'Daybreak', '#3D5AFE', '#FF9E7A', '日出见证人', '日出你见过很多次，每次都是因为还没睡。', '2027 年，你熬过的夜，会变成上线的那一天。'],
  'night burst': ['magma', '岩浆橙', 'Magma', '#FF4D1C', '#FFC24B', '一点就着', '平时没动静，一上头就是通宵。', '2027 年会有一个晚上，你做出让自己都愣住的东西。'],
  'night steady': ['moon', '月光银', 'Moonlight', '#E6ECF7', '#8A96B8', '深夜慢炖', '不赶，不卷，夜里慢慢磨一件东西。', '2027 年，你慢慢磨的那件东西，会被很多人看见。'],
  'day long': ['evergreen', '常青绿', 'Evergreen', '#12C46B', '#C6F55A', '打卡狂魔', '每天都来一点，像给植物浇水。', '2027 年，你会把一件小事浇成大树。'],
  'day burst': ['volt', '闪电黄', 'High Voltage', '#FFF04A', '#FF9F1C', '死线战神', '平时不响，死线前一天顶一个月。', '2027 年，你的下一次爆发，会被更多人记住。'],
  'day steady': ['sky', '晴空蓝', 'Clear Sky', '#6FBFFF', '#D3F3FF', '情绪稳定', '白天干活，晚上关机，稳得不像写代码的。', '2027 年，好运会在一个普通的下午来找你。'],
};
const PALETTE = [...RARE, ...Object.values(COMMON)].map((c, i) => ({id: c[0], name: c[1], hex: c[3], hex2: c[4], rare: i < RARE.length}));

// night: share of tokens used 00:00-05:59, or null when the summary has no hours.
function colour(streak, latest, activeDays, total, peakTokens, cacheShare, lead, night) {
  const late = !!latest && nightMinutes(latest) >= 24 * 60;
  const nightly = night !== null ? night >= .15 : late;
  const burst = peakTokens / (total / activeDays);
  const rare = RARE.filter((c, i) => [streak >= 100, night !== null && night >= .3, total >= 1e10][i]);
  let id, name, en, hex, hex2, nick, rule = null, line, prophecy;
  if (rare.length) {
    [id, name, en, hex, hex2, nick, rule, line, prophecy] = rare[0];
    line = line.replace('{night}', night !== null ? Math.round(night * 100) : 0).replace('{total}', `${Math.round(total / 1e8)} 亿`);
  } else {
    const how = streak >= 30 ? 'long' : burst >= 4 ? 'burst' : 'steady';
    [id, name, en, hex, hex2, nick, line, prophecy] = COMMON[`${nightly ? 'night' : 'day'} ${how}`];
  }
  const tags = [];
  if (late) tags.push(`${+latest.slice(0, 2)}:${latest.slice(3, 5)} 才睡`);
  if (streak >= 14) tags.push(`连签 ${streak} 天`);
  if (lead.share >= .35) tags.push(`${lead.name} 铁粉`);
  if (burst >= 3) tags.push(`单日爆发 ${burst.toFixed(1)} 倍`);
  if (cacheShare >= .9) tags.push('上下文大户');
  if (activeDays >= 200) tags.push('全勤');
  return {id, name, en, hex, hex2, nick, line, prophecy, rule, tags: (tags.length ? tags : [`用了 ${activeDays} 天`]).slice(0, 3), burst, palette: PALETTE};
}

if (typeof module !== 'undefined') module.exports = {buildYear};

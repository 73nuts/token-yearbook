# token-yearbook (for Claude)

"Token 时报": reads the local logs of AI coding tools on the user's own computer and draws the year as nine shareable serif pages (1080×1350 each), a long image and a square card. Two front ends on one template: the command line (`yearbook.py`) and the website https://tokens.fatecandle.com (reads the picked folder in the browser). Public repo: 73nuts/token-yearbook.

Ledger: `~/.claude/GAME.md`. Line T-029, requirements and open decisions in `~/.claude/games/tasks/T-029-token-yearbook.md` — that table is the acceptance bar; read it first. `.claude/activeContext.md` loads at start; it says where things stand. Docs index: `docs/README.md`.

## Commands

- Draw from this computer's logs: `python3 yearbook.py` (`--themes candy`, `--vs friend.json`, `--from summary.json`, `--no-open`). Needs Python 3, Google Chrome, Pillow.
- Build the site: `python3 site/build.py` (redraws the made-up reader in every theme into `site/public/img/`, writes `site/public/app/page.html` and `demo.json`; run it after any change to `src/template.html` or `src/stats.js`).
- Deploy: `cd site && npx wrangler@4 deploy`. Needs the owner's go each time.
- Local site: `cd site && npx wrangler@4 dev --local --port 8811` (once: `npx wrangler@4 d1 migrations apply token-yearbook --local`). Stop it when the work is done. This machine has a proxy: `curl --noproxy '*'` for localhost.
- Checks: `node site/check_collect.mjs` (browser collector against `src/collect.py`, record by record, on this computer's logs; `HOME=$PWD/site/fixtures/home node site/check_collect.mjs 2026` runs it on made-up logs of tools this computer lacks); `node site/check_browsers.cjs` (the whole website flow in WebKit, Firefox and Chromium, on made-up logs; needs the local site and Playwright).

## File map

- `src/collect.py`: command-line collector. `site/public/app/collect-worker.js`: its browser twin; the two follow the same rules line for line.
- `src/stats.js`: the one copy of the numbers (totals, prices, year colour); inlined into the page by both front ends.
- `src/template.html`: all pages, the card, the comparison page, and the seven themes (aura, sunset, candy, garden, sky, citrus, vinyl; each theme is CSS variables under `[data-theme=x]` plus one drawing function in `DRAW`).
- `src/render.py`: template → headless Chrome → PNG → JPGs. `src/fonts.py`: downloads the fonts once to `~/.cache/token-annual/fonts`.
- `site/public/index.html`: home page. `site/public/app/reader.js`: full-screen reader and end screen. `app.js`: collect, draw, zip. `export.js`: page → JPEG inside the hidden iframe.
- `site/worker.js` + `site/migrations/`: shared links (D1 `token-yearbook`, table `reports`). `site/redirect/`: fatecandle.com → tokens.fatecandle.com.
- `site/demo.py`: the made-up reader used for every published sample.

## Architecture rules

1. Local-first: collectors read only date, hour, tool, model and token counts from local logs; never chat text, code, paths or session ids. No network in the collector, no background process, no login.
2. One bad record skips that record and is counted, never the whole source. Missing data is reported as missing, never estimated.
3. Pictures are drawn on the user's machine (Chrome for the command line, the visitor's own browser on the site). The only upload is the numbers summary and the square card, and only when the visitor presses 「生成我的专属链接」; the visitor can delete it.
4. The public repo and every published sample carry the made-up reader's numbers, never the owner's.

## Design

Not bound by `~/projects/design-language`; no reference to follow, the owner asked for my own best taste. The only fixed rule is serif type for Chinese, Latin and figures. What the owner accepted (2026-12-08): each theme is a nameable physical scene on a bright full-page gradient with solid bold serif numerals, and no two themes share a palette or a composition. What the owner rejected: several themes derived from one colour or one layout, dark grounds with line or chart drawings, big flat colour blocks with extra-bold type. History and reasons: `docs/research/对标.md`. Show the owner a contact sheet of all themes side by side before building a full set.

## Pitfalls

- Safari's engine, when a page is exported to a picture: the library's own last step waits ten seconds a page; copying `corner-*-shape` wipes `border-radius`; offset and inset `box-shadow` are drawn in the wrong place. All three are handled in `export.js` and `template.html` (see `docs/网页版.md`); a new theme must not use offset or inset box-shadows.
- Headless Chrome paints at most 16384 px in one shot (white below that): the command line shoots the pages in several shots from `#from-N` (six pages each at scale 2) and joins them with Pillow; the comparison page is its own shot.
- The app's browser pane cannot read fonts from `~/.cache` and cannot open the long image: look at JPGs with Preview, look at the site through the local server.
- `site/build.py` re-creates `site/public/img/` from scratch, so a deleted theme leaves no folder behind; links saved in a deleted theme fall back to aura.

## Gates

Pushing to the public repo, deploying the site, publishing a package and charging money need the owner's explicit go, each time.

Reference data: `~/Documents/token-yearbook-2026.json` (owner's own 2026 export from the reference site's exporter; do not overwrite).

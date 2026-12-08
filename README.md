# Token 年鉴

样张和介绍：https://tokens.fatecandle.com

你和 AI 的一年，画成一套能发朋友圈的图：9 张单页正好拼成九宫格，也能合成一张长图。结尾送你一种年度颜色，其中三种是稀有色。

```bash
git clone https://github.com/73nuts/token-yearbook && cd token-yearbook && python3 yearbook.py
```

跑完会打开 `out/share/`，每套样式一个文件夹：`01.jpg` 到 `09.jpg` 是九宫格，`long.jpg` 是长图。

需要 Python 3 和 Google Chrome；出 JPG 还要 Pillow（`pip3 install pillow`）。

## 读了什么

只读 Claude Code（`~/.claude/projects`）和 Codex（`~/.codex/sessions`）日志里的日期、时刻、模型和 Token 数。不读、不存、不显示聊天内容和文件路径，不联网，不装后台。某个工具没装就跳过；读不了的行跳过并告诉你跳了几行，不估算。

## 和朋友比

你的汇总存在 `out/summary-<年份>.json`，只有日期、钟点、工具、模型和 Token 数。互相发这个文件，再跑：

```bash
python3 yearbook.py --vs 朋友的summary.json
```

会多出一页：你们俩的颜色，谁更能聊、谁更能熬、谁更坚持。

## 样式

六套：Noir（黑底香槟金）、Folio（杂志纸）、Cloth（布面烫金）、Zine（颗粒纸加酸绿）、Press（报纸号外）、Riso（双色孔版）。只要一套就加 `--themes riso`。

每套还有一张方形小卡 `card.jpg`，适合发 X 和即刻。

## 许可

MIT。随便用、随便改，留着 LICENSE 就行。

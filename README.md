# Token 年鉴

在自己电脑上统计 AI 编程工具一年用了多少 Token，出一套能发朋友圈的年度长图：9 张单页正好拼成九宫格，也能合成一张长图。

- 只读日期、工具、模型和 Token 数，不读聊天内容，不联网上传，不装后台。
- 4 套样式：Noir、Folio、Cloth、Zine。
- 结尾送你一种年度颜色，看看朋友是哪种。

## 用法

需要 Python 3、Google Chrome，导出分享 JPG 还要 Pillow（`pip3 install pillow`）。

```bash
python3 src/render.py 你的用量汇总.json
```

图在 `out/share/<样式>/`：`long.jpg` 是长图，`01.jpg` 到 `09.jpg` 是九宫格。

用量汇总现在用的是 tokens.sinyu1012.cn 导出脚本的 JSON 格式。自己的采集器还在写。

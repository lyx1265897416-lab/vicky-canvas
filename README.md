# vicky-canvas · Vicky 调图工具

给 Vicky 用的通用「拖文字 / 调底图 / 多尺寸」网页工具。纯静态页，放在 GitHub Pages：

- 首页（所有项目）：https://lyx1265897416-lab.github.io/vicky-canvas/
- 某个项目：`https://lyx1265897416-lab.github.io/vicky-canvas/edit.html?p=<项目id>`
- 自测（确认只写进 `_selftest/`，不算她的确认）：链接后加 `&selftest=1`

**这份 README 是写给以后的 Claude 的。** 给 Vicky 的说明在工具里的「帮助」（右上角 ?）。

仓库是公开的：不要放任何 key、token、本机绝对路径以外的隐私数据；素材只放要她调的图。

---

## 1. 目录

```
index.html              首页（读 projects/index.json）
edit.html               工具页（?p=<id>）
assets/app.js, app.css  工具本体（所有项目共用，加项目不用改）
site.json               保存服务地址从哪读（realtime-drama-app 的 relays.json 里的 gateway）
projects/<id>/config.json   项目描述
projects/<id>/img/          素材（文件名带内容哈希）
projects/<id>/thumb/        首页缩略图（build_index.py 生成）
projects/index.json         首页列表（build_index.py 生成）
tools/new_project.py    从图片 / 文字生成项目
tools/build_index.py    重建首页列表和缩略图
tools/check_project.py  检查 config 和素材
tools/set_defaults.py   把一份位置 JSON（比如她的确认）写成项目默认位置
tools/read_confirmed.py 读她的确认
tools/publish.sh        检查 + 提交 + 推送 + 等 Pages 部署 + 核对 200
```

## 2. 新建项目

简单项目（一套底图 + 几个透明 PNG 文字层 + 几个尺寸）直接用命令行：

```bash
cd ~/Interactive\ storyline/projects/vicky-canvas
python3 tools/new_project.py poster-1209 --name "海报 12-09" --desc "首页 banner 标题位置" \
  --size "2:3=1080x1620" --size "9:16=1080x1920" --size "1:1=1080x1080" \
  --base "底图=/path/bg.jpg" --compare "原版=/path/orig.jpg" \
  --layer "标题=/path/title.png@cy=0.82" \
  --layer "角标=/path/badge.png@x=60,y=60,adjust=x+y+s+o" \
  --text "日期=12 月 9 日@size=56,color=#ffffff,weight=700,cy=0.93" \
  --guide "*/safe=0.05" --guide "9:16/hline=0.8:字幕线"
bash tools/publish.sh "新项目 poster-1209"
```

- `--size 标签=宽x高[@id]`：画框，坐标都按这个全分辨率像素记。
- `--base [尺寸/]标签=路径`：底图（不写尺寸 = 所有尺寸共用，默认「盖满居中」）；`--compare` 是对照图（只用来对比）。
- `--layer 标签=PNG[@参数]`：图片层；`--text 标签=文字[@参数]`：纯文字层（页面里用系统字体渲染）。
  位置参数 `x,y`（左上角像素）或 `cx,cy`（中心比例，默认 0.5）；`s` 缩放；`adjust=x+y+s+r+o(+t)` 开放哪些属性；
  `axis=y` 拖动默认只上下（页面里有开关）；`bleed=1` 允许出血；`scale=0.5-1.5` 缩放范围。
- `--guide 尺寸/类型=参数[:标签]`：`hline=0.1`、`vline=0.5`、`rect=x,y,w,h`（危险区，会提示「压到」）、`safe=上,右,下,左`（安全区，可吸附）；尺寸写 `*` = 全部。

多个条目（比如几部剧各一套图）、同一尺寸几张底图、跟随底图的抠图层、裁切预览等，用 `--spec spec.json`。
参考 `~/Interactive storyline/projects/narra-app/output/narra-covers-1208-orig/tools/to_canvas.py`（Narra 封面的迁移脚本，就是生成一个 spec 再调 `new_project.build`）。

### spec / config 结构

```jsonc
{
 "id": "narra-covers-1208", "name": "…", "desc": "…", "itemLabel": "剧",
 "output": {"v": "1208t", "extra": {"card_t": {…}}},   // 确认 JSON 的 v 和附加字段（给出图脚本用；extra 以本机 config 为准写入）
 "sizes": [{"id": "c11", "label": "3:4 卡片", "w": 1080, "h": 1440,
            "guides": [{"type": "hline", "at": 0.1, "label": "10%", "tone": "safe", "snap": true},
                       {"type": "rect", "x": 0.7, "y": 0.75, "w": 0.3, "h": 0.25, "label": "播放键区", "tone": "danger", "warn": true},
                       {"type": "frame", "x": 0, "y": 0.1, "w": 1, "h": 0.75, "r": 0.214, "tone": "ref"}],
            "previews": {"of": "c11", "label": "App 里 1:1 方框", "crops": [{"label": "题材格", "x": 0, "y": 0.1, "w": 1, "h": 0.75, "r": 0.214}]}}],
 "items": [{"id": "academia", "name": "…",
   "bases": {"c11": {"w": 1080, "h": 1920, "variants": [{"id": "plain", "label": "纯底图", "src": "img/…"},
                                                          {"id": "orig", "label": "原版对照", "src": "img/…", "compare": true}]}},
   "layers": [  // 从下到上
     {"id": "base", "type": "base", "label": "底图"},                       // 盖满画框，不会露白
     {"id": "top", "type": "image", "label": "蓝色顶标", "src": "img/…", "w": 1020, "h": 230, "gb": [1,0,1020,230],
      "adjust": ["x","y","s"], "dragAxis": "y", "scale": [0.5, 1.5]},
     {"id": "fg", "follow": "base", "label": "人物", "srcBySize": {"c11": "img/…"}},   // 跟随底图（抠图压字），不能单独动
     {"id": "date", "type": "text", "text": "12 月 9 日", "size": 56, "color": "#fff", "weight": 700, "adjust": ["x","y","s","o","t"]}],
   "defaults": {"c11": {"base": {"x": 0, "y": -320, "s": 1}, "top": {"x": 40, "y": 22, "s": 1}}}}]   // 层在某尺寸有默认位置 = 这个尺寸有这层
}
```

坐标：`x, y` = 层左上角在该尺寸全分辨率画框里的像素；`s` = 相对层原始像素大小的缩放；`r` 旋转（度，绕层中心）；`o` 透明度 0–1；`t` 文字内容。
`gb` = 字形框（透明 PNG 不透明部分），用来选中、吸附、检查出画。`rev` 由脚本自动算：默认位置一变，页面里本机暂存的旧调整就作废。

## 3. 发布

```bash
bash tools/publish.sh "说明"
```

会跑 build_index + check_project，提交推送，等 Pages 部署完，再 curl 首页、edit.html、每个项目的 config 看是不是 200。
发给 Vicky 的就是项目链接 `…/vicky-canvas/edit.html?p=<id>`（地址不变，改了重新发布即可）。

## 4. 她点「确认」之后

确认由本机 app-gateway（launchd `com.vicky.realtime.app-gateway`，8870，有公网隧道）收：
页面从 `site.json → relays.json → gateway` 拿地址，POST `/canvas-confirm/save`。
代码在本机 `tools/realtime-relays/canvas_confirm.py`（不在本仓库），按**本机这个仓库里**的 `projects/<id>/config.json` 校验
（只收 config 里有的条目 / 尺寸 / 层 / 属性，数值有范围，单条 ≤256KB，同一来源每小时 ≤30 次），所以新项目必须先在本机仓库里存在。

存放：`~/.vicky-canvas/confirmed/<id>/`
- `latest.json` 最新一次；`history/<时间>-v<第几版>-<确认码>.json` 每次都留；`index.jsonl` 每次一行
- `_selftest/` 自测写这里
- 某个项目想存到别处：`~/.vicky-canvas/dirs.json` 写 `{"<id>": "/绝对路径"}`（不进仓库）

读：

```bash
python3 tools/read_confirmed.py <id>            # 第几版、时间、确认码、路径
python3 tools/read_confirmed.py <id> --history  # 所有版本
python3 tools/read_confirmed.py <id> --path     # 只要 latest.json 路径
```

确认 JSON：`{"project", "v", …output.extra, "exported", "saved_at", "code", "n", "pos": {条目: {尺寸: {层: {"x","y","s"(,"r","o","t")}}}}}`。
确认码 = `sha256(紧凑 JSON 的 pos)[:6]`，页面和服务各算一遍，对不上会拒收。
保存失败时页面会自动复制 JSON 并显示确认码，她会直接发过来，存成文件用法一样。

## 5. 接到出图脚本

出图脚本读 `pos[条目][尺寸][层]` 就行。Narra 封面：

```bash
cd ~/Interactive\ storyline/projects/narra-app/output/narra-covers-1208-orig
python3 tools/make_t.py --pos ~/.vicky-canvas/confirmed/narra-covers-1208/latest.json --out build_try
```

（`v=1208t`、`card_t` 由 config 的 `output` 带上，和旧拖拽页导出的格式一样。）
想让她下次从确认版开始调：`python3 tools/set_defaults.py <id> <latest.json>` 再 publish。

## 6. 工具页功能（改 assets/app.js 时对照）

选层再拖（第一下只选中；选中后在画框里任意处拖都只动这一层；轻点换选）· 底图盖满不露白 · 缩放角点 / 旋转钮（按 adjust 开放）·
撤销重做（⌘Z / ⇧⌘Z，撤销会跳回改动发生的剧和尺寸）· 重置本层 / 本尺寸 / 全部 · 画布缩放平移（⌘滚轮、触控板捏合、双指、空格拖、空白处拖；适应 ⇧1 / 100% ⇧0）·
吸附中线 / 边缘 / 参考线（⌥ 或 ⌘ 临时关，⇧ 锁方向）· 图层面板（显示 / 隐藏 / 锁定）· 属性面板（X / Y / 缩放 / 旋转 / 透明度输入，方向键微调 1px、⇧ 10px）·
对照（切换 / 并排，C 键；对照目标 = compare 底图或默认位置）· 尺寸总览（实时缩略图，点击切换）· 裁切预览（previews）· 检查（出画、压到危险区）·
本机自动暂存（localStorage，按 rev 隔离）· 导出 / 导入 / 复制 JSON · 确认保存（失败退回复制 JSON + 确认码）。
手机（≤860px）：工具栏在底部、图层 / 属性是不挡画布的抽屉、尺寸总览是底部横条。

自测：`window.__vc` 暴露了 pos / ui / payload 等，headless 脚本可以直接用。不要用 Claude 内置浏览器或 Chrome 工具测（会给她弹授权框），用 node + playwright（全局已装）配系统 Chrome headless。

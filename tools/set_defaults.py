#!/usr/bin/env python3
"""把一份位置 JSON（她的确认 latest.json，或页面导出的）写成项目的默认位置，下次打开就从这里开始。
  python3 tools/set_defaults.py <项目 id> <json 路径>      （只覆盖 JSON 里有、且 config 里存在的层）
改完 rev 会变，页面里本机暂存的旧调整自动作废。再 publish。"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vc  # noqa: E402

pid, src = sys.argv[1], Path(sys.argv[2]).expanduser()
cfg = vc.load(pid)
pos = json.loads(src.read_text(encoding='utf-8'))
pos = pos.get('pos', pos)
n = 0
for it in cfg['items']:
    for z, d in (pos.get(it['id']) or {}).items():
        for lid, q in (d or {}).items():
            if z in it['defaults'] and lid in it['defaults'][z]:
                it['defaults'][z][lid] = {k: q[k] for k in ('x', 'y', 's', 'r', 'o', 't') if k in q}
                n += 1
vc.dump(pid, cfg)
errs = vc.check(pid)
print(f'{pid}：写入 {n} 个默认位置，rev={cfg["rev"]}' + (''.join('\n  ⚠ ' + e for e in errs)))

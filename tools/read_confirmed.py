#!/usr/bin/env python3
"""读 Vicky 的确认结果（gateway 存在本机 ~/.vicky-canvas/confirmed/<项目 id>/）。
  python3 tools/read_confirmed.py <项目 id>              最新一次的概要（第几版、时间、确认码、文件路径）
  python3 tools/read_confirmed.py <项目 id> --path       只打印 latest.json 的路径（给出图脚本用：--pos "$(...)"）
  python3 tools/read_confirmed.py <项目 id> --json       打印 latest.json 全文
  python3 tools/read_confirmed.py <项目 id> --history    列出所有版本
  加 --selftest 读自测记录（_selftest/，不算她的确认）"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vc  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('id')
ap.add_argument('--path', action='store_true')
ap.add_argument('--json', action='store_true')
ap.add_argument('--history', action='store_true')
ap.add_argument('--selftest', action='store_true')
a = ap.parse_args()
d = vc.confirmed_dir(a.id) / ('_selftest' if a.selftest else '')
latest = d / 'latest.json'
if a.path:
    print(latest)
    sys.exit(0 if latest.exists() else 1)
if not latest.exists():
    print(f'还没有确认：{latest} 不存在')
    sys.exit(1)
if a.json:
    print(latest.read_text(encoding='utf-8'))
elif a.history:
    for line in (d / 'index.jsonl').read_text(encoding='utf-8').splitlines():
        j = json.loads(line)
        print(f'第 {j["n"]} 版  {j["saved_at"]}  {j["code"]}  {d / j["file"]}')
else:
    j = json.loads(latest.read_text(encoding='utf-8'))
    n = sum(len(b) for a2 in j['pos'].values() for b in a2.values())
    print(f'{a.id}：第 {j["n"]} 版 · {j["saved_at"]} · 确认码 {j["code"]} · {len(j["pos"])} 个条目 / {n} 个层位置\n{latest}')
    for u in j.get('added') or []:   # 她在页面里抠图加进来的层（图片在本机）
        print(f'  抠图层 {u["id"]}（{u["label"]}，{u["item"]}，{u["w"]}×{u["h"]}）→ {u["file"]}')

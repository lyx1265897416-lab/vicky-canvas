#!/usr/bin/env python3
"""检查项目 config 和素材：python3 tools/check_project.py [项目 id ...]（不写 = 全部）。有问题退出码 1。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vc  # noqa: E402

ids = sys.argv[1:] or [p.parent.name for p in sorted(vc.PROJECTS.glob('*/config.json'))]
bad = 0
for pid in ids:
    errs = vc.check(pid)
    print(('✗ ' if errs else '✓ ') + pid + ''.join('\n    ' + e for e in errs))
    bad += bool(errs)
sys.exit(1 if bad else 0)

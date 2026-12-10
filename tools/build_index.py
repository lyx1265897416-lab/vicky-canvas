#!/usr/bin/env python3
"""重建首页的项目列表 projects/index.json，并给每个项目出首页缩略图 projects/<id>/thumb/（按默认位置合成，只合成图片层）。
新建 / 改项目后跑一次（publish.sh 会自动跑）。"""
import json
import math
import sys
import time
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vc  # noqa: E402

TH = 360


def compose(pdir, it, S):
    z = S['id']
    k = TH / S['h']
    W, H = round(S['w'] * k), TH
    out = Image.new('RGB', (W, H), (0, 0, 0))
    for l in it['layers']:
        q = it['defaults'].get(z, {}).get('base' if l.get('follow') else l['id'])
        if not q:
            continue
        if l.get('type') == 'base':
            b = it['bases'][z]
            v = next((v for v in b['variants'] if not v.get('compare')), b['variants'][0])
            src, w, h = v['src'], b['w'], b['h']
        elif l.get('follow'):
            src = (l.get('srcBySize') or {}).get(z)
            w, h = it['bases'][z]['w'], it['bases'][z]['h']
        elif l.get('type') == 'image':
            src, w, h = l['src'], l['w'], l['h']
        else:
            continue
        if not src:
            continue
        im = Image.open(pdir / src).convert('RGBA')
        s = q.get('s', 1) * k
        im = im.resize((max(1, math.ceil(w * s)), max(1, math.ceil(h * s))), Image.LANCZOS)
        if q.get('o') is not None:
            im.putalpha(im.getchannel('A').point(lambda a, o=q['o']: round(a * o)))
        if q.get('r'):
            cx, cy = q['x'] * k + im.width / 2, q['y'] * k + im.height / 2
            im = im.rotate(-q['r'], resample=Image.BICUBIC, expand=True)
            x0, y0 = round(cx - im.width / 2), round(cy - im.height / 2)
        else:
            x0, y0 = round(q['x'] * k), round(q['y'] * k)
        layer = Image.new('RGBA', out.size, (0, 0, 0, 0))
        layer.paste(im, (x0, y0), im)
        out = Image.alpha_composite(out.convert('RGBA'), layer).convert('RGB')
    return out


def stamp():
    """各页面里 app.js / app.css / theme.js / owner.js / cutout.js 的 ?v= 换成内容哈希，改了工具代码手机上不会读到旧缓存"""
    import hashlib
    import re
    root = vc.ROOT
    for page in ('edit.html', 'index.html', 'cutout.html'):
        if not (root / page).is_file():
            continue
        html = (root / page).read_text(encoding='utf-8')
        for f in ('app.js', 'app.css', 'theme.js', 'owner.js', 'cutout.js'):
            h = hashlib.md5((root / 'assets' / f).read_bytes()).hexdigest()[:8]
            html = re.sub(r'assets/' + re.escape(f) + r'\?v=[^"\']*', f'assets/{f}?v={h}', html)
        (root / page).write_text(html, encoding='utf-8')


def main():
    stamp()
    rows = []
    for cf in sorted(vc.PROJECTS.glob('*/config.json')):
        pdir = cf.parent
        cfg = json.loads(cf.read_text(encoding='utf-8'))
        sizes = {s['id']: s for s in cfg['sizes']}
        picks = []
        if len(cfg['items']) > 1:
            for it in cfg['items'][:3]:
                z = next((s['id'] for s in cfg['sizes'] if s['id'] in it['defaults']), None)
                if z:
                    picks.append((it, sizes[z]))
        else:
            it = cfg['items'][0]
            picks = [(it, sizes[s['id']]) for s in cfg['sizes'] if s['id'] in it['defaults']][:3]
        td = pdir / 'thumb'
        td.mkdir(exist_ok=True)
        for old in td.glob('*.jpg'):
            old.unlink()
        covers = []
        for it, S in picks:
            p = td / f'{it["id"]}-{S["id"]}.{cfg.get("rev", "0")}.jpg'
            compose(pdir, it, S).save(p, quality=84, optimize=True, progressive=True)
            covers.append('thumb/' + p.name)
        rows.append({'id': cfg['id'], 'name': cfg.get('name') or cfg['id'], 'desc': cfg.get('desc') or '', 'items': len(cfg['items']),
                     'itemLabel': cfg.get('itemLabel') or '条目', 'sizes': [s['label'] for s in cfg['sizes']],
                     'updated': cfg.get('updated') or time.strftime('%m-%d', time.localtime(cf.stat().st_mtime)), 'covers': covers})
    rows.sort(key=lambda r: r['updated'], reverse=True)
    (vc.PROJECTS / 'index.json').write_text(json.dumps(rows, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print('首页列表：', ', '.join(r['id'] for r in rows) or '（空）')


if __name__ == '__main__':
    main()

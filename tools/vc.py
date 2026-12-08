"""vicky-canvas 工具脚本共用的小函数：路径、图片导出、默认位置、config 校验、确认结果读取。"""
import hashlib
import json
import math
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = ROOT / 'projects'
SITE = json.loads((ROOT / 'site.json').read_text(encoding='utf-8'))
BASE_URL = SITE['base_url']
HOME = Path(os.environ.get('VICKY_CANVAS_HOME') or (Path.home() / '.vicky-canvas'))
ID_RE = re.compile(r'^[a-z0-9][a-z0-9-]{0,63}$')
ADJ_KEYS = ('x', 'y', 's', 'r', 'o', 't')


def link(pid, selftest=False):
    return f'{BASE_URL}edit.html?p={pid}' + ('&selftest=1' if selftest else '')


def load(pid):
    return json.loads((PROJECTS / pid / 'config.json').read_text(encoding='utf-8'))


def dump(pid, cfg):
    cfg['rev'] = rev_of(cfg)
    (PROJECTS / pid / 'config.json').write_text(json.dumps(cfg, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def rev_of(cfg):
    """默认位置或层的几何变了 → rev 变 → 页面里本机暂存的旧调整作废（避免套到错的坐标上）"""
    key = {'sizes': [(s['id'], s['w'], s['h']) for s in cfg['sizes']],
           'items': [(it['id'], it['defaults'], [(l['id'], l.get('w'), l.get('h'), l.get('type')) for l in it['layers']]) for it in cfg['items']]}
    return hashlib.sha1(json.dumps(key, sort_keys=True).encode()).hexdigest()[:10]


def put_image(im, pdir, stem, max_px=1920, kind=None):
    """把 PIL 图存进项目 img/：长边不超过 max_px；有透明用 webp，否则 jpg；文件名带内容哈希（换图自动刷新缓存）。返回相对项目目录的路径。"""
    from PIL import Image
    alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
    if kind is None:
        kind = 'webp' if alpha else 'jpg'
    k = min(1.0, max_px / max(im.width, im.height))
    if k < 1:
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    d = pdir / 'img'
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / f'_tmp.{kind}'
    if kind == 'jpg':
        im.convert('RGB').save(tmp, quality=86, optimize=True, progressive=True)
    else:
        im.convert('RGBA' if alpha else 'RGB').save(tmp, 'WEBP', quality=90, method=6)
    name = f'{stem}.{hashlib.md5(tmp.read_bytes()).hexdigest()[:10]}.{kind}'
    os.replace(tmp, d / name)
    return 'img/' + name


def glyph_box(im, thr=110):
    """透明图里不透明部分的外框（字形框），坐标按原图像素"""
    import numpy as np
    if im.mode != 'RGBA':
        return [0, 0, im.width, im.height]
    a = np.asarray(im.getchannel('A')) > thr
    ys, xs = np.nonzero(a)
    if not len(xs):
        return [0, 0, im.width, im.height]
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def cover(W, H, bw, bh):
    """底图盖满画框、居中的默认位置"""
    s = max(W / bw, H / bh)
    s = math.ceil(s * 1000) / 1000
    return {'x': round((W - bw * s) / 2), 'y': round((H - bh * s) / 2), 's': s}


def cover_ok(W, H, bw, bh, q):
    return (q['s'] * bw >= W - 0.5 and q['s'] * bh >= H - 0.5 and q['x'] <= 0.5 and q['y'] <= 0.5
            and q['x'] + bw * q['s'] >= W - 0.5 and q['y'] + bh * q['s'] >= H - 0.5)


def check(pid):
    """检查一个项目：返回问题列表（空 = 没问题）"""
    errs = []
    pdir = PROJECTS / pid
    if not ID_RE.match(pid):
        errs.append(f'项目 id 不合规：{pid}（只用小写字母、数字、横杠）')
    try:
        cfg = load(pid)
    except Exception as e:
        return [f'config.json 读不了：{e}']
    if cfg.get('id') != pid:
        errs.append(f'config.id={cfg.get("id")} 和目录名 {pid} 不一致')
    sizes = {s['id']: s for s in cfg.get('sizes') or []}
    if not sizes:
        errs.append('没有尺寸')
    for it in cfg.get('items') or []:
        L = {l['id']: l for l in it.get('layers') or []}
        bases = [l for l in L.values() if l.get('type') == 'base']
        if len(bases) > 1:
            errs.append(f'{it["id"]}：底图层不止一个')
        for l in L.values():
            for k in l.get('adjust') or []:
                if k not in ADJ_KEYS:
                    errs.append(f'{it["id"]}/{l["id"]}：不认识的可调属性 {k}')
            srcs = [l.get('src')] + list((l.get('srcBySize') or {}).values())
            for s in filter(None, srcs):
                if not (pdir / s).is_file():
                    errs.append(f'{it["id"]}/{l["id"]}：图片不存在 {s}')
        for z, d in (it.get('defaults') or {}).items():
            if z not in sizes:
                errs.append(f'{it["id"]}：defaults 里有未知尺寸 {z}')
                continue
            S = sizes[z]
            for lid, q in d.items():
                if lid not in L:
                    errs.append(f'{it["id"]}/{z}：defaults 里有未知层 {lid}')
                    continue
                if not all(isinstance(q.get(k), (int, float)) for k in ('x', 'y', 's')):
                    errs.append(f'{it["id"]}/{z}/{lid}：默认位置缺 x / y / s')
                    continue
                if L[lid].get('type') == 'base':
                    b = (it.get('bases') or {}).get(z)
                    if not b:
                        errs.append(f'{it["id"]}/{z}：有底图层但没有 bases[{z}]')
                        continue
                    for v in b.get('variants') or []:
                        if not (pdir / v['src']).is_file():
                            errs.append(f'{it["id"]}/{z}：底图不存在 {v["src"]}')
                    if L[lid].get('cover', True) and not cover_ok(S['w'], S['h'], b['w'], b['h'], q):
                        errs.append(f'{it["id"]}/{z}：默认底图位置没盖满画框 {q}')
    return errs


def confirmed_dir(pid):
    m = HOME / 'dirs.json'
    if m.is_file():
        d = json.loads(m.read_text(encoding='utf-8')).get(pid)
        if d:
            return Path(d)
    return HOME / 'confirmed' / pid

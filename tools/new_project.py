#!/usr/bin/env python3
"""从一组图片和文字层生成一个调图项目：projects/<id>/config.json + img/。不用改工具代码。

最常用（一张图 + 几个透明 PNG 文字层，几个尺寸）：
  python3 tools/new_project.py poster-1209 --name "海报 12-09" \\
      --size "2:3=1080x1620" --size "9:16=1080x1920" --size "1:1=1080x1080" \\
      --base "底图=~/x/bg.jpg" --compare "原版=~/x/orig.jpg" \\
      --layer "标题=~/x/title.png@cy=0.82" --layer "角标=~/x/tag.png@x=60,y=60,adjust=x+y+s+o" \\
      --text "日期=12 月 9 日@size=56,color=#ffffff,weight=700,cy=0.93"

  --size     标签=宽x高[@id]            id 不写就按标签自动起（2:3 → 2x3）
  --base     [尺寸/]标签=路径            不写尺寸 = 所有尺寸都用这张；写了只给那个尺寸（尺寸写标签或 id）
  --compare  [尺寸/]标签=路径            对照图（原版之类），只用来对比，不能叠文字
  --layer    标签=透明PNG[@参数]         参数：x / y（左上角像素）或 cx / cy（中心在画框的比例，默认 0.5）、s 缩放、
                                        adjust=x+y+s+r+o（能调的属性，默认 --adjust）、axis=y（拖动默认只上下）、bleed=1（允许出血）、
                                        scale=0.5-1.5（缩放范围）、id=title（层 id，不写自动起）
  --text     标签=文字[@参数]            纯文字层：size / color / weight / font / align / lh（行高）/ ls（字距），位置参数同上
  --adjust   默认可调属性，x,y,s（可加 r 旋转、o 透明度、t 改文字）
  --guide    尺寸/类型=参数              参考线：尺寸/hline=0.1:标签 · 尺寸/vline=0.5 · 尺寸/rect=x,y,w,h:标签（比例）· 尺寸/safe=上,右,下,左（比例）
                                        尺寸写 * 表示所有尺寸
  --item-label 剧 / --desc 说明 / --max-px 1920（素材长边上限）/ --force（覆盖已有项目）

多个条目（几部剧各一套图）或更复杂的结构用 --spec spec.json（格式见 README「spec」一节）。
生成后：python3 tools/publish.sh "新项目 xxx" 推上去，链接 = https://lyx1265897416-lab.github.io/vicky-canvas/edit.html?p=<id>
"""
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vc  # noqa: E402


def size_id(label, used):
    s = re.sub(r'[^a-z0-9]+', 'x', label.lower()).strip('x') or 's'
    base, n = s, 2
    while s in used:
        s, n = f'{base}{n}', n + 1
    return s


def kv(s):
    """"a=1,b=x" → dict（数值自动转）"""
    out = {}
    for part in filter(None, s.split(',')):
        k, _, v = part.partition('=')
        try:
            v = float(v) if re.fullmatch(r'-?\d+(\.\d+)?', v) else v
        except ValueError:
            pass
        out[k.strip()] = v
    return out


def split_arg(a):
    """"标签=路径@参数" → (标签, 路径, 参数 dict)；文字层的文字里可以有 =，只按第一个 = 和最后一个 @ 分"""
    label, _, rest = a.partition('=')
    params = {}
    if '@' in rest:
        rest, _, ps = rest.rpartition('@')
        params = kv(ps)
    return label.strip(), rest, params


def parse_guide(g, sizes):
    tgt, _, rest = g.partition('/')
    typ, _, val = rest.partition('=')
    val, _, label = val.partition(':')
    nums = [float(x) for x in val.split(',') if x]
    if typ in ('hline', 'vline'):
        gd = {'type': typ, 'at': nums[0], 'snap': True}
    elif typ == 'rect':
        gd = {'type': 'rect', 'x': nums[0], 'y': nums[1], 'w': nums[2], 'h': nums[3], 'tone': 'danger', 'warn': True}
    elif typ == 'safe':
        t, r, b, l = (nums + nums + nums + nums)[:4]
        gd = {'type': 'rect', 'x': l, 'y': t, 'w': 1 - l - r, 'h': 1 - t - b, 'tone': 'safe', 'snap': True}
    else:
        raise SystemExit(f'不认识的参考线类型：{typ}')
    if label:
        gd['label'] = label
    ids = [s['id'] for s in sizes] if tgt == '*' else [s['id'] for s in sizes if tgt in (s['id'], s['label'])]
    if not ids:
        raise SystemExit(f'参考线的尺寸找不到：{tgt}')
    return ids, gd


def spec_from_args(a):
    sizes, used = [], set()
    for s in a.size:
        m = re.fullmatch(r'(.+?)=(\d+)x(\d+)(?:@([a-z0-9-]+))?', s.strip())
        if not m:
            raise SystemExit(f'--size 格式是 标签=宽x高[@id]：{s}')
        sid = m.group(4) or size_id(m.group(1), used)
        used.add(sid)
        sizes.append({'id': sid, 'label': m.group(1), 'w': int(m.group(2)), 'h': int(m.group(3))})
    for g in a.guide or []:
        ids, gd = parse_guide(g, sizes)
        for s in sizes:
            if s['id'] in ids:
                s.setdefault('guides', []).append(dict(gd))
    bases = []
    for flag, cmp in ((a.base, False), (a.compare or [], True)):
        for b in flag:
            label, path, _ = split_arg(b)
            only = None
            if '/' in label:
                tgt, label = label.split('/', 1)
                only = [s['id'] for s in sizes if tgt in (s['id'], s['label'])]
                if not only:
                    raise SystemExit(f'--base 的尺寸找不到：{tgt}')
            bases.append({'label': label, 'path': path, 'sizes': only, 'compare': cmp})
    layers = []
    adj = [x for x in a.adjust.split(',') if x]
    for b in a.layer or []:
        label, path, p = split_arg(b)
        layers.append({'label': label, 'type': 'image', 'path': path, 'p': p, 'adjust': adj})
    for b in a.text or []:
        label, text, p = split_arg(b)
        layers.append({'label': label, 'type': 'text', 'text': text.replace('\\n', '\n'), 'p': p, 'adjust': adj})
    return {'id': a.id, 'name': a.name or a.id, 'desc': a.desc or '', 'itemLabel': a.item_label, 'maxPx': a.max_px, 'sizes': sizes,
            'items': [{'id': 'main', 'name': a.name or a.id, 'bases': bases, 'layers': layers}]}


def lid_of(label, used):
    s = re.sub(r'[^a-z0-9]+', '-', label.lower()).strip('-') or 'layer'
    s = s if s[0].isalpha() else 'l' + s
    base, n = s, 2
    while s in used or s == 'base':
        s, n = f'{base}{n}', n + 1
    used.add(s)
    return s


def place(p, S, w, h):
    """层的默认位置：x / y 像素，或 cx / cy 比例（默认居中）"""
    s = float(p.get('s', 1))
    x = p['x'] if 'x' in p else S['w'] * float(p.get('cx', 0.5)) - w * s / 2
    y = p['y'] if 'y' in p else S['h'] * float(p.get('cy', 0.5)) - h * s / 2
    return {'x': round(float(x)), 'y': round(float(y)), 's': s}


def build(spec, force=False):
    pid = spec['id']
    if not vc.ID_RE.match(pid):
        raise SystemExit('项目 id 只用小写字母、数字、横杠')
    pdir = vc.PROJECTS / pid
    if pdir.exists():
        if not force:
            raise SystemExit(f'{pdir} 已经存在（覆盖加 --force）')
        shutil.rmtree(pdir)
    pdir.mkdir(parents=True)
    mx = int(spec.get('maxPx') or 1920)
    sizes = spec['sizes']
    SZ = {s['id']: s for s in sizes}
    cache = {}

    def put(path, stem):
        path = str(Path(path).expanduser())
        if path not in cache:
            im = Image.open(path)
            im.load()
            im = im.convert('RGBA') if (im.mode in ('RGBA', 'LA', 'P') and ('A' in im.getbands() or 'transparency' in im.info)) else im.convert('RGB')
            cache[path] = (vc.put_image(im, pdir, stem, mx), im)
        return cache[path]

    items = []
    for it in spec['items']:
        iid = it['id']
        out = {'id': iid, 'name': it.get('name') or iid, 'bases': {}, 'layers': [], 'defaults': {s['id']: {} for s in sizes}}
        # 底图：每个尺寸可以有几张（切换 / 对照），同一尺寸里尺寸按第一张算
        for k, b in enumerate(it.get('bases') or []):
            src, im = put(b['path'], f'{iid}-base{k}')
            for z in b.get('sizes') or SZ:
                d = out['bases'].setdefault(z, {'w': im.width, 'h': im.height, 'variants': []})
                vid = b.get('id') or ('cmp' if b.get('compare') else 'v') + str(len(d['variants']))
                v = {'id': vid, 'label': b['label'], 'src': src}
                if b.get('compare'):
                    v['compare'] = True
                d['variants'].append(v)
        if out['bases']:
            out['layers'].append({'id': 'base', 'type': 'base', 'label': it.get('baseLabel') or '底图'})
            for z, d in out['bases'].items():
                out['defaults'][z]['base'] = vc.cover(SZ[z]['w'], SZ[z]['h'], d['w'], d['h'])
        used = set()
        for L in it.get('layers') or []:
            lid = L.get('id') or (L.get('p') or {}).get('id') or lid_of(L['label'], used)
            used.add(lid)
            p = L.get('p') or {}
            lay = {'id': lid, 'type': L.get('type', 'image'), 'label': L['label']}
            adj = L.get('adjust') or (p.get('adjust', '').split('+') if p.get('adjust') else ['x', 'y', 's'])
            if p.get('adjust'):
                adj = p['adjust'].split('+')
            lay['adjust'] = adj
            if p.get('axis') or L.get('dragAxis'):
                lay['dragAxis'] = p.get('axis') or L.get('dragAxis')
            if p.get('bleed') or L.get('bleedOk'):
                lay['bleedOk'] = True
            if p.get('scale') or L.get('scale'):
                sc = L.get('scale') or [float(x) for x in str(p['scale']).split('-')]
                lay['scale'] = sc
            if L.get('follow'):   # 跟随底图的层（比如人物抠图压字）：每个尺寸一张，和底图同样大小、同样位置
                lay['follow'] = 'base'
                lay['srcBySize'] = {z: put(path, f'{iid}-{lid}-{z}')[0] for z, path in L['paths'].items()}
                lay.pop('adjust', None)
                out['layers'].append(lay)
                continue
            if lay['type'] == 'image':
                src, im = put(L['path'], f'{iid}-{lid}')
                lay.update({'src': src, 'w': im.width, 'h': im.height, 'gb': vc.glyph_box(im)})
                w, h = im.width, im.height
            else:
                for k_src, k_dst in (('size', 'size'), ('color', 'color'), ('weight', 'weight'), ('font', 'font'), ('align', 'align'), ('lh', 'lineHeight'), ('ls', 'letterSpacing')):
                    v = p.get(k_src, L.get(k_dst))
                    if v is not None:
                        lay[k_dst] = v
                lay['text'] = L['text']
                sz = float(lay.get('size', 72))
                lines = L['text'].split('\n')
                w, h = max(len(x) for x in lines) * sz * 0.9, len(lines) * sz * float(lay.get('lineHeight', 1.2))   # 估算（页面里按真实字体量）
            out['layers'].append(lay)
            for z in (L.get('sizes') or SZ):
                if z in (L.get('pos') or {}):
                    out['defaults'][z][lid] = dict(L['pos'][z])
                else:
                    out['defaults'][z][lid] = place(p, SZ[z], w, h)
        for z, d in (it.get('defaults') or {}).items():   # 显式默认位置覆盖
            for lid, q in d.items():
                out['defaults'].setdefault(z, {})[lid] = dict(q)
        out['defaults'] = {z: d for z, d in out['defaults'].items() if d}
        items.append(out)
    cfg = {'id': pid, 'name': spec.get('name') or pid, 'desc': spec.get('desc') or '', 'itemLabel': spec.get('itemLabel') or '条目',
           'output': spec.get('output') or {'v': 'canvas1'}, 'sizes': sizes, 'items': items}
    for k in ('created', 'notes'):
        if spec.get(k):
            cfg[k] = spec[k]
    vc.dump(pid, cfg)
    errs = vc.check(pid)
    if errs:
        print('⚠ 检查发现问题：\n  ' + '\n  '.join(errs))
    tot = sum(f.stat().st_size for f in (pdir / 'img').iterdir()) / 1e6 if (pdir / 'img').exists() else 0
    print(f'项目已生成：{pdir}（素材 {tot:.2f} MB）')
    print('推送后链接：', vc.link(pid))
    return cfg


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('id', nargs='?')
    ap.add_argument('--spec')
    ap.add_argument('--name')
    ap.add_argument('--desc')
    ap.add_argument('--item-label', default='条目')
    ap.add_argument('--size', action='append', default=[])
    ap.add_argument('--base', action='append', default=[])
    ap.add_argument('--compare', action='append', default=[])
    ap.add_argument('--layer', action='append', default=[])
    ap.add_argument('--text', action='append', default=[])
    ap.add_argument('--guide', action='append', default=[])
    ap.add_argument('--adjust', default='x,y,s')
    ap.add_argument('--max-px', type=int, default=1920)
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args()
    if a.spec:
        spec = json.loads(Path(a.spec).expanduser().read_text(encoding='utf-8'))
        if a.id:
            spec['id'] = a.id
    else:
        if not (a.id and a.size and (a.base or a.layer or a.text)):
            ap.error('至少要有 id、一个 --size、和底图或层')
        spec = spec_from_args(a)
    build(spec, a.force)
    import build_index
    build_index.main()


if __name__ == '__main__':
    main()

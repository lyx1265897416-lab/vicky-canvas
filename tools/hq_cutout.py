"""抠图「高质量」模式的本机计算（gateway 的 /canvas-confirm/cutout 每次请求起一个子进程跑它）。
模型：BiRefNet-general（MIT，github.com/ZhengPeng7/BiRefNet），ONNX 文件来自 rembg 的 GitHub Release（MIT）。
不联网、不调任何付费接口；模型和 Python 环境都在 ~/.vicky-canvas/（不进仓库），没有就跑 tools/setup_hq.sh 装一次。

用法：python hq_cutout.py 输入图 输出.png   → 输出 1024×1024 灰度遮罩（白 = 保留），页面自己缩放到原图大小。
"""
import os
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

HOME = Path(os.environ.get('VICKY_CANVAS_HOME') or (Path.home() / '.vicky-canvas'))
MODEL = HOME / 'models' / 'BiRefNet-general-epoch_244.onnx'
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


def main(src, dst):
    t0 = time.time()
    so = ort.SessionOptions()
    so.intra_op_num_threads = max(2, (os.cpu_count() or 4) - 2)   # 给线上中转留两个核
    s = ort.InferenceSession(str(MODEL), so, providers=['CPUExecutionProvider'])
    t1 = time.time()
    im = Image.open(src).convert('RGB')
    x = (np.asarray(im.resize((1024, 1024), Image.BILINEAR), np.float32) / 255. - MEAN) / STD
    y = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[-1][0, 0]
    m = 1 / (1 + np.exp(-y))
    Image.fromarray((m * 255 + .5).clip(0, 255).astype(np.uint8), 'L').save(dst, optimize=True)
    print(f'load {t1 - t0:.1f}s run {time.time() - t1:.1f}s', file=sys.stderr)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])

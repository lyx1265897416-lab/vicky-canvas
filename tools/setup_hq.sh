#!/bin/bash
# 抠图「高质量」模式的本机环境（只装一次）：Python 环境 + BiRefNet-general 模型（MIT，约 973MB，从 rembg 的 GitHub Release 下载，免费）。
# 都放 ~/.vicky-canvas/，不进仓库。装好后 gateway 的 /canvas-confirm/cutout 就能用（gateway 不用重启）。
set -euo pipefail
H="${VICKY_CANVAS_HOME:-$HOME/.vicky-canvas}"
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy ALL_PROXY all_proxy   # 本机代理会让下载超时
mkdir -p "$H/models"
if [ ! -x "$H/venv/bin/python" ]; then
  /usr/bin/python3 -m venv "$H/venv"
  "$H/venv/bin/pip" install -q --disable-pip-version-check "onnxruntime==1.19.2" numpy pillow
fi
M="$H/models/BiRefNet-general-epoch_244.onnx"
if [ ! -s "$M" ]; then
  curl --noproxy '*' -fL --retry 3 -o "$M.part" https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx
  mv "$M.part" "$M"
fi
ls -la "$M"
"$H/venv/bin/python" -c "import onnxruntime; print('onnxruntime', onnxruntime.__version__)"

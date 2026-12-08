#!/bin/bash
# 发布：重建首页列表 → 检查所有项目 → 提交推送 → 等 Pages 部署完 → 核对链接返回 200
#   bash tools/publish.sh "提交说明"
set -e
cd "$(dirname "$0")/.."
MSG="${1:-更新}"
python3 tools/build_index.py
python3 tools/check_project.py
git add -A
if git diff --cached --quiet; then echo "没有改动"; else git commit -q -m "$MSG"; fi
git push -q origin main
SHA=$(git rev-parse HEAD)
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
BASE=$(python3 -c "import json;print(json.load(open('site.json'))['base_url'])")
echo "等 Pages 部署 $SHA …"
for i in $(seq 1 60); do
  ST=$(gh api "repos/$REPO/pages/builds/latest" -q '.status + " " + .commit' 2>/dev/null || echo "? ?")
  set -- $ST
  if [ "$1" = "built" ] && [ "$2" = "$SHA" ]; then echo "已部署"; break; fi
  if [ "$1" = "errored" ]; then echo "Pages 部署失败"; exit 1; fi
  sleep 5
done
PARTS=$(python3 -c "import json;m=json.load(open('models/models.json'));print(' '.join([m['ort']['wasm']]+['models/'+p[0] for x in m['models'].values() for p in x['parts']]))")
for u in "" "edit.html" "cutout.html" "projects/index.json" "assets/theme.js" "assets/cutout.js" "models/models.json" "assets/vendor/ort/ort.webgpu.min.mjs" $PARTS; do
  printf '%s %s\n' "$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' "$BASE$u?t=$(date +%s)")" "$BASE$u"
done
for p in projects/*/config.json; do
  id=$(basename "$(dirname "$p")")
  printf '%s %s\n' "$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' "${BASE}projects/$id/config.json?t=$(date +%s)")" "${BASE}edit.html?p=$id"
done

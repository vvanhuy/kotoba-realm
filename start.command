#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$DIR/index.html" ]; then
  cd "$DIR"
elif [ -f "$DIR/言靈之境/index.html" ]; then
  cd "$DIR/言靈之境"
else
  cd "$DIR"
fi

URL="http://localhost:8765/"
echo "正在啟動「言靈之境 Kotoba Realm」本機伺服器：$URL"
echo "若瀏覽器未自動開啟，請手動前往 $URL"
echo "按 Ctrl+C 或關閉此視窗即可停止伺服器。"

(sleep 1 && open "$URL") &
exec python3 -m http.server 8765

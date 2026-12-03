#!/usr/bin/env bash
# Atualiza a biblioteca WA-JS (nightly) usada pela extensão. Depois, recarregue a extensão em chrome://extensions.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="https://github.com/wppconnect-team/wa-js/releases/download/nightly/wppconnect-wa.js"
curl -fL "$URL" -o lib/wppconnect-wa.js.new
mv lib/wppconnect-wa.js.new lib/wppconnect-wa.js
head -c 300 lib/wppconnect-wa.js | grep -o "wa-js v[0-9A-Za-z.\-]*" || true
echo "Pronto. Agora recarregue a extensão em chrome://extensions e dê F5 no WhatsApp Web."

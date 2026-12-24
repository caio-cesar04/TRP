#!/usr/bin/env bash
# Instala (1ª vez), compila e inicia o app local. Uso: ./iniciar.sh
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js não encontrado. Instale a versão 20.19+ (ou 22+) em https://nodejs.org" >&2
  exit 1
fi
NODE_OK=$(node -e 'const [a,b]=process.versions.node.split(".").map(Number);console.log((a>20||(a===20&&b>=19))?1:0)')
if [ "$NODE_OK" != "1" ]; then
  echo "Node $(node -v) é antigo demais. Precisa de 20.19+ (ou 22+)." >&2
  exit 1
fi

[ -d node_modules ] || npm install --no-audit --no-fund
if [ ! -f dist/index.html ] || [ -n "$(find src index.html package.json -newer dist/index.html -print -quit)" ]; then
  npm run build
fi

PORT="${PORT:-4173}"
export PORT
( sleep 1.5; (xdg-open "http://localhost:$PORT" || open "http://localhost:$PORT") >/dev/null 2>&1 || true ) &
exec node server/index.js

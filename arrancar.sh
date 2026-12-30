#!/usr/bin/env bash
# WasiLimpia completo en local: ETA (MindSpore) + API (NestJS) + Web (React).
# Uso: ./arrancar.sh   (Ctrl+C detiene todo)
set -euo pipefail
cd "$(dirname "$0")"
export ETA_URL="${ETA_URL:-http://127.0.0.1:8001}"
export PORT="${PORT:-3000}"
export VITE_API_URL="${VITE_API_URL:-http://localhost:3000}"
[ -f .env ] && set -a && . ./.env && set +a

echo "== Instalando dependencias (solo la primera vez demora) =="
[ -d services/api/node_modules ] || (cd services/api && npm install)
[ -d apps/web/node_modules ] || (cd apps/web && npm install)
(cd services/api && npm run build)

PY=python3
[ -x services/eta/.venv/bin/python ] && PY="$PWD/services/eta/.venv/bin/python"

pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT INT TERM

echo "== ETA MindSpore en http://127.0.0.1:8001 =="
(cd services/eta && ETA_PUERTO=8001 "$PY" -m app.main) & pids+=($!)
echo "== API NestJS en http://localhost:3000 =="
(cd services/api && node dist/main.js) & pids+=($!)
sleep 3
curl -sf http://127.0.0.1:8001/salud >/dev/null && echo "ETA OK" || echo "ETA aún calentando (MindSpore demora la primera vez)"
curl -sf http://localhost:3000/salud && echo " <- API OK"

echo "== Web en http://localhost:5173 =="
echo "Entra con admin@wasilimpia.local / demo1234"
(cd apps/web && npm run dev -- --host 127.0.0.1 --port 5173) & pids+=($!)
wait

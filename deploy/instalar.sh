#!/usr/bin/env bash
# Instala o actualiza BeAModel en este servidor. Se puede ejecutar tantas veces como haga falta.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${BAM_PORT:-8770}"; TS_PORT="${BAM_TS_PORT:-8446}"

[ "$(id -u)" -ne 0 ] || { echo "Ejecútalo con tu usuario, no como root."; exit 1; }
command -v docker >/dev/null || { echo "Falta Docker: https://docs.docker.com/engine/install/ubuntu/"; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Falta el complemento 'docker compose'."; exit 1; }
if ! docker ps -q -f name='^beamodel$' | grep -q . && ss -ltn 2>/dev/null | grep -q "127.0.0.1:$PORT \|0.0.0.0:$PORT \|\*:$PORT "; then
  echo "El puerto $PORT ya está ocupado. Repite con otro: BAM_PORT=8771 $0"; exit 1
fi

umask 077; mkdir -p data
[ -f data/claves.env ] || cp deploy/claves.env.example data/claves.env
chmod 700 data; chmod 600 data/claves.env
printf 'BAM_UID=%s\nBAM_GID=%s\nBAM_PORT=%s\n' "$(id -u)" "$(id -g)" "$PORT" > .env

echo "Construyendo (la primera vez tarda unos minutos)…"
docker compose up -d --build
for _ in $(seq 60); do curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break; sleep 1; done
curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null || { echo "No arrancó. Mira: docker compose logs"; exit 1; }
docker image prune -f >/dev/null

if command -v tailscale >/dev/null; then
  SUDO=""; tailscale serve status >/dev/null 2>&1 || SUDO="sudo"
  if tailscale serve status 2>/dev/null | grep -q ":$TS_PORT" && ! tailscale serve status 2>/dev/null | grep -A3 ":$TS_PORT" | grep -q "127.0.0.1:$PORT"; then
    echo "El puerto $TS_PORT de Tailscale ya lo usa otra app. Repite con otro: BAM_TS_PORT=8447 $0"
  elif $SUDO tailscale serve --bg --https="$TS_PORT" "http://127.0.0.1:$PORT" >/dev/null || sudo tailscale serve --bg --https="$TS_PORT" "http://127.0.0.1:$PORT" >/dev/null; then
    NAME=$(tailscale status --json | grep -m1 '"DNSName"' | sed 's/.*: "\(.*\)\.".*/\1/')
    echo; echo "  Abre en el PC y escribe en la app Android:  https://$NAME:$TS_PORT"
  fi
else echo "Tailscale no está instalado: solo se puede abrir desde este servidor."; fi
[ -f data/codigo-inicial.txt ] && echo "  Código para crear tu cuenta:                 $(cat data/codigo-inicial.txt)"
echo "  Claves de IA (opcional):                     en el panel, Ajustes, Modelos de IA"; echo

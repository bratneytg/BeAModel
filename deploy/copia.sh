#!/usr/bin/env bash
# Copia de seguridad completa y cifrada con contraseña. Uso: deploy/copia.sh [carpeta de destino]
set -euo pipefail
cd "$(dirname "$0")/.."; OUT="${1:-$HOME}/beamodel-$(date +%Y%m%d-%H%M).tar.enc"; umask 077
docker compose stop >/dev/null; trap 'docker compose start >/dev/null' EXIT
tar -C . --exclude=data/tmp --exclude=data/thumbs -cf - data | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -out "$OUT"
echo "Copia en $OUT"; echo "Para restaurar: openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in ARCHIVO | tar -xf -"

#!/usr/bin/env bash
# Trae los cambios de GitHub y reinicia solo si hay algo nuevo.
#   deploy/actualizar.sh          una vez
#   deploy/actualizar.sh --auto   cada 10 minutos (temporizador de systemd de tu usuario)
#   deploy/actualizar.sh --parar  quita el temporizador
set -euo pipefail
cd "$(dirname "$0")/.."; D="$HOME/.config/systemd/user"
case "${1:-}" in
  --auto) mkdir -p "$D"
    printf '[Unit]\nDescription=Actualizar BeAModel\n[Service]\nType=oneshot\nExecStart=%s/deploy/actualizar.sh\n' "$PWD" > "$D/beamodel.service"
    printf '[Unit]\nDescription=Actualizar BeAModel cada 10 min\n[Timer]\nOnBootSec=3min\nOnUnitActiveSec=10min\n[Install]\nWantedBy=timers.target\n' > "$D/beamodel.timer"
    systemctl --user daemon-reload; systemctl --user enable --now beamodel.timer; loginctl enable-linger "$USER" 2>/dev/null || sudo loginctl enable-linger "$USER"; echo "Actualización automática activada."; exit;;
  --parar) systemctl --user disable --now beamodel.timer; rm -f "$D"/beamodel.{timer,service}; systemctl --user daemon-reload; echo "Desactivada."; exit;;
esac
A=$(git rev-parse HEAD); git pull --ff-only -q; B=$(git rev-parse HEAD)
[ "$A" = "$B" ] && exit 0
echo "Nueva versión ${B:0:7}"; docker compose up -d --build; docker image prune -f >/dev/null

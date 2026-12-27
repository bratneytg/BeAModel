#!/usr/bin/env bash
# Crea la firma de la app Android. Hazlo UNA vez y guarda el archivo: sin él no podrás actualizar la app encima.
set -euo pipefail
umask 077; F="${1:-$HOME/beamodel-firma.p12}"; [ -e "$F" ] && { echo "Ya existe $F"; exit 1; }
P=$(openssl rand -hex 20); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
openssl req -x509 -newkey rsa:4096 -sha256 -days 10950 -nodes -subj "/CN=BeAModel" -keyout "$T/k" -out "$T/c" 2>/dev/null
openssl pkcs12 -export -inkey "$T/k" -in "$T/c" -name beamodel -passout "pass:$P" -out "$F"; echo "$P" > "$F.clave"
echo "Firma en $F y su contraseña en $F.clave. Guárdalas fuera del repositorio."
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then R=$(git -C "$(dirname "$0")/.." remote get-url origin | sed -E 's#.*github.com[:/]##; s#\.git$##'); base64 -w0 "$F" | gh secret set ANDROID_KEYSTORE -R "$R"; printf %s "$P" | gh secret set ANDROID_KEYSTORE_PASSWORD -R "$R"; echo "Secretos guardados en GitHub. Lanza el flujo 'Android' para compilar."
else echo; echo "En GitHub, Settings, Secrets and variables, Actions, crea:"; echo "  ANDROID_KEYSTORE           pega la salida de:  base64 -w0 $F"; echo "  ANDROID_KEYSTORE_PASSWORD  pega el contenido de:  $F.clave"; fi

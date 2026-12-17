#!/usr/bin/env bash
# Descarga las fotos elegidas de Unsplash a public/img (2400 px de ancho).
# Uso: bash scripts/descargar-fotos.sh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public/img
get() {
  echo "$1"
  curl -fsSL -o "public/img/$1" "https://unsplash.com/photos/$2/download?force=true&w=2400"
}
get valle-de-aran-1.jpg GbiF3bEqCpo
get valle-de-aran-2.jpg -9xnpit2CgQ
get picos-de-europa-1.jpg HWdvT20lGFk
get picos-de-europa-2.jpg ZJnRi-JZu4Y
get cabo-de-gata-1.jpg Q_kfMjowpeQ
get cabo-de-gata-2.jpg zfGN0wraklY
get sierra-de-gredos-1.jpg pLr7uuBiErE
get sierra-de-gredos-2.jpg iZTbPnPJhNE
get selva-de-irati-1.jpg jVU-byHUaY8
get selva-de-irati-2.jpg i1Cwjg8erJ8
get ribeira-sacra-1.jpg spoAuX1s0Vw
get ribeira-sacra-2.jpg zOb-vaMMgrQ
echo "Listo. Revisa public/img y ejecuta: npm run dev"

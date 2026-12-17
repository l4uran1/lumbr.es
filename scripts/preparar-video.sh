#!/usr/bin/env bash
# Prepara un clip de fuego para la web: sin audio, 720 px de alto, bucle sin corte y peso contenido.
# Uso: bash scripts/preparar-video.sh descarga.mp4 fuego-chimenea.mp4
set -euo pipefail
cd "$(dirname "$0")/.."
in="$1"; out="public/video/$2"; fade=1
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$in")
end=$(awk -v d="$dur" 'BEGIN { printf "%.3f", d }')
off=$(awk -v d="$dur" -v f="$fade" 'BEGIN { printf "%.3f", d - 2 * f }')
mkdir -p public/video
# El primer segundo se funde sobre el final, así el último fotograma enlaza con el primero.
ffmpeg -y -i "$in" -filter_complex \
  "[0:v]scale=-2:720,split[a][b];[a]trim=${fade}:${end},setpts=PTS-STARTPTS[main];[b]trim=0:${fade},setpts=PTS-STARTPTS[head];[main][head]xfade=transition=fade:duration=${fade}:offset=${off}[v]" \
  -map "[v]" -an -c:v libx264 -crf 26 -preset slow -pix_fmt yuv420p -movflags +faststart "$out"
echo "Listo: $out"

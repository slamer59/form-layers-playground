#!/usr/bin/env sh
# Render the two C4 SVGs to PNG with Chrome headless + ImageMagick.
# Override the browser with CHROME_HEADLESS_SHELL=/path/to/chrome-headless-shell.
set -eu
cd "$(dirname "$0")"

BIN=${CHROME_HEADLESS_SHELL:-}
if [ -z "$BIN" ]; then
  BIN=$(ls "$HOME"/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-linux64/chrome-headless-shell 2>/dev/null | tail -1)
fi
[ -n "$BIN" ] || { echo "chrome-headless-shell not found; set CHROME_HEADLESS_SHELL" >&2; exit 1; }
command -v magick >/dev/null || { echo "ImageMagick (magick) not found" >&2; exit 1; }

render() {
  name=$1
  height=$2
  "$BIN" --no-sandbox --no-zygote --disable-gpu --disable-dev-shm-usage --hide-scrollbars \
    --force-device-scale-factor=2 --window-size=1100,"$height" --virtual-time-budget=3000 \
    --screenshot="$PWD/$name-full.png" "file://$PWD/$name.svg" >/dev/null 2>&1
  magick "$name-full.png" -fuzz 1% -trim +repage -bordercolor white -border 24 "$name.png"
  rm -f "$name-full.png"
  echo "$name.png"
}

render c4-containers 620
render c4-components 1120
render c4-backend 820

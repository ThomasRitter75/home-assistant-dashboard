#!/usr/bin/env bash
# Renders the README screenshots from dev/screenshot.html with the test data
# into docs/images/. Needs a build (npm run build), chromium, curl, python3
# with Pillow, and optipng (optional).
#
#     scripts/screenshots.sh
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
out="${root:?}/docs/images"
port="${SCREENSHOT_PORT:-5199}"
browser="${CHROMIUM:-chromium}"

for tool in "${browser}" curl python3; do
    if ! command -v "${tool}" >/dev/null; then
        echo "Missing: ${tool}" >&2
        exit 1
    fi
done
if ! python3 -I -c "import PIL" 2>/dev/null; then
    echo "Missing: Pillow for python3" >&2
    exit 1
fi
if [[ ! -f "${root:?}/dist/ha-dashboard.js" ]]; then
    echo "No build found: run npm run build first" >&2
    exit 1
fi

work="$(mktemp -d)"
if [[ ! -d "${work:?}" || "${work}" == "/" ]]; then
    echo "mktemp gave no usable directory" >&2
    exit 1
fi
server=""
cleanup() {
    if [[ -n "${server}" ]]; then
        kill "${server}" 2>/dev/null || true
    fi
    rm -rf -- "${work:?}"
}
trap cleanup EXIT
mkdir -p -- "${work:?}/profile" "${work:?}/shots"

python3 -I -m http.server "${port}" --bind 127.0.0.1 --directory "${root:?}" \
    >"${work:?}/server.log" 2>&1 &
server=$!
# Wait until the server answers, and stop if it died (e.g. port taken)
page="http://127.0.0.1:${port}/dev/screenshot.html"
for _ in {1..50}; do
    if curl -sf -o /dev/null -- "${page}"; then
        break
    fi
    if ! kill -0 "${server}" 2>/dev/null; then
        echo "The web server did not start:" >&2
        cat -- "${work:?}/server.log" >&2
        exit 1
    fi
    sleep 0.1
done
curl -sf -o /dev/null -- "${page}"

# name, shot, window width in CSS px (= image width at scale 1), dark (0/1)
shots=(
    "overview-light overview 1360 0"
    "overview-dark overview 1360 1"
    "room-card room 468 0"
    "device-list-card device-list 468 0"
    "climate-card climate 688 0"
    "weather-card weather 688 0"
    "header-card header 1008 0"
    "header-card-phone header-phone 391 0"
)

# Render everything first; docs/images only changes when all shots worked
for entry in "${shots[@]}"; do
    read -r name shot width dark <<<"${entry}"
    file="${work:?}/shots/${name}.png"
    "${browser}" --headless --no-sandbox --disable-gpu --hide-scrollbars \
        --user-data-dir="${work:?}/profile" --force-device-scale-factor=2 \
        --window-size="${width},1600" --virtual-time-budget=4000 \
        --screenshot="${file}" "${page}?shot=${shot}&dark=${dark}" >/dev/null 2>&1
    if [[ ! -s "${file}" ]]; then
        echo "No screenshot for ${name}" >&2
        exit 1
    fi
    # Cut the empty page below the cards, keeping the 24 px page padding
    python3 -I - "${file}" <<'PY'
import sys
from PIL import Image

path = sys.argv[1]
image = Image.open(path).convert("RGB")
width, height = image.size
background = image.getpixel((1, height - 1))
bottom = height
while bottom > 1:
    row = image.crop((0, bottom - 1, width, bottom)).getcolors(width)
    if row is None or len(row) > 1 or row[0][1] != background:
        break
    bottom -= 1
if bottom == height:
    sys.exit(f"{path}: the cards reach the bottom edge, raise the window height")
padding = 48  # 24 CSS px at scale 2
image.crop((0, 0, width, min(height, bottom + padding))).save(path, optimize=True)
PY
    if command -v optipng >/dev/null; then
        optipng -quiet -o2 -- "${file}"
    fi
    echo "${name}.png"
done

mkdir -p -- "${out:?}"
for entry in "${shots[@]}"; do
    read -r name _ <<<"${entry}"
    mv -f -- "${work:?}/shots/${name}.png" "${out:?}/${name}.png"
done

#!/usr/bin/env bash
# Copy a test build straight into Home Assistant (no release, no HACS).
#
# Set one of these variables (e.g. in .env):
#   HA_WWW_DIR=/path/to/mounted/config/www   (Samba share "config")
#   HA_SSH=root@homeassistant.local          (SSH add-on, key-based login)
#
# The bundle ends up at /config/www/ha-dashboard-dev/ha-dashboard.js,
# served by Home Assistant as /local/ha-dashboard-dev/ha-dashboard.js.
# The font files and their licence are copied next to it.
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if [[ -f .env ]]; then
    # shellcheck disable=SC1091
    source .env
fi

# Rollup does not empty dist/: remove fonts from earlier builds (fixed path, after the cd)
rm -f -- dist/ha-dashboard-*.woff2
npm run build

src="dist/ha-dashboard.js"
[[ -f "$src" ]] || { echo "Build output missing: $src" >&2; exit 1; }
license="dist/ha-dashboard-fonts-OFL.txt"
[[ -f "$license" ]] || { echo "Build output missing: $license" >&2; exit 1; }
# Fonts: with nullglob an unmatched glob gives an empty list, checked below
shopt -s nullglob
fonts=(dist/ha-dashboard-*.woff2)
shopt -u nullglob
(( ${#fonts[@]} > 0 )) || { echo "Build output missing: dist/ha-dashboard-*.woff2" >&2; exit 1; }
files=("$src" "$license" "${fonts[@]}")

if [[ -n "${HA_WWW_DIR:-}" ]]; then
    [[ -d "${HA_WWW_DIR:?}" && "${HA_WWW_DIR}" != "/" ]] || { echo "HA_WWW_DIR is not a directory: $HA_WWW_DIR" >&2; exit 1; }
    mkdir -p -- "${HA_WWW_DIR:?}/ha-dashboard-dev"
    cp -- "${files[@]}" "${HA_WWW_DIR:?}/ha-dashboard-dev/"
elif [[ -n "${HA_SSH:-}" ]]; then
    ssh -- "${HA_SSH:?}" 'mkdir -p /config/www/ha-dashboard-dev'
    scp -- "${files[@]}" "${HA_SSH:?}:/config/www/ha-dashboard-dev/"
else
    echo "Please set HA_WWW_DIR or HA_SSH (see the header of this script)." >&2
    exit 1
fi

stamp="$(date +%s)"
echo "Copied. Resource URL in Home Assistant: /local/ha-dashboard-dev/ha-dashboard.js?v=${stamp}"
echo "(Do not load it together with the HACS version.)"

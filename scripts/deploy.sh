#!/usr/bin/env bash
# Copy a test build straight into Home Assistant (no release, no HACS).
#
# Set one of these variables (e.g. in .env):
#   HA_WWW_DIR=/path/to/mounted/config/www   (Samba share "config")
#   HA_SSH=root@homeassistant.local          (SSH add-on, key-based login)
#
# The file ends up at /config/www/ha-dashboard-dev/ha-dashboard.js,
# served by Home Assistant as /local/ha-dashboard-dev/ha-dashboard.js
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if [[ -f .env ]]; then
    # shellcheck disable=SC1091
    source .env
fi

npm run build

src="dist/ha-dashboard.js"
[[ -f "$src" ]] || { echo "Build output missing: $src" >&2; exit 1; }

if [[ -n "${HA_WWW_DIR:-}" ]]; then
    [[ -d "${HA_WWW_DIR:?}" && "${HA_WWW_DIR}" != "/" ]] || { echo "HA_WWW_DIR is not a directory: $HA_WWW_DIR" >&2; exit 1; }
    mkdir -p -- "${HA_WWW_DIR:?}/ha-dashboard-dev"
    cp -- "$src" "${HA_WWW_DIR:?}/ha-dashboard-dev/ha-dashboard.js"
elif [[ -n "${HA_SSH:-}" ]]; then
    ssh -- "${HA_SSH:?}" 'mkdir -p /config/www/ha-dashboard-dev'
    scp -- "$src" "${HA_SSH:?}:/config/www/ha-dashboard-dev/ha-dashboard.js"
else
    echo "Please set HA_WWW_DIR or HA_SSH (see the header of this script)." >&2
    exit 1
fi

stamp="$(date +%s)"
echo "Copied. Resource URL in Home Assistant: /local/ha-dashboard-dev/ha-dashboard.js?v=${stamp}"
echo "(Do not load it together with the HACS version.)"

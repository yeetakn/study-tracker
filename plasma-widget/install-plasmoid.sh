#!/usr/bin/env bash
# Installs the already-built YKS plasmoid for the current user.
#
# This is the script bundled with the desktop application: it never builds the
# helper (no cargo needed) and works when the bundle is read-only (e.g. an
# AppImage), because the package is copied to a writable temp directory first.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
plugin_id="com.yeetakn.calismadefteri.yks"
source_package="$here/package"

if [ ! -d "$source_package" ]; then
    echo "Plasmoid paketi bulunamadı: $source_package" >&2
    exit 1
fi

if ! command -v kpackagetool6 >/dev/null 2>&1; then
    echo "kpackagetool6 bulunamadı; widget kurulamıyor." >&2
    exit 1
fi

work="$(mktemp -d "${TMPDIR:-/tmp}/calisma-defteri-plasmoid.XXXXXX")"
trap 'rm -rf "$work"' EXIT
cp -a "$source_package" "$work/package"
chmod +x "$work/package/contents/bin/yks-widget-helper" 2>/dev/null || true

if kpackagetool6 --type Plasma/Applet --list 2>/dev/null | grep -q "$plugin_id"; then
    kpackagetool6 --type Plasma/Applet --upgrade "$work/package"
else
    kpackagetool6 --type Plasma/Applet --install "$work/package"
fi

echo "Kurulum tamamlandı: $plugin_id"

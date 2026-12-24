#!/usr/bin/env bash
# Builds the helper and produces an installable .plasmoid archive.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
output="$here/com.yeetakn.calismadefteri.yks.plasmoid"

"$here/build.sh"

rm -f "$output"
if command -v zip >/dev/null 2>&1; then
    (cd "$here/package" && zip -r "$output" . -x 'contents/bin/.gitignore')
elif command -v bsdtar >/dev/null 2>&1; then
    (cd "$here/package" && bsdtar -cf "$output" --format=zip --exclude 'contents/bin/.gitignore' .)
else
    echo "Paketlemek için 'zip' veya 'bsdtar' gerekli." >&2
    exit 1
fi

echo "Paket hazır: $output"
echo "Kurulum: kpackagetool6 --type Plasma/Applet --install $output"

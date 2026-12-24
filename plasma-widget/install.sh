#!/usr/bin/env bash
# Builds and installs the YKS countdown plasmoid for the current user.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

"$here/build.sh"
"$here/install-plasmoid.sh"

echo
echo "Widget'ı eklemek için:"
echo "  - Masaüstüne sağ tıkla > Widget'ları Ekle > 'YKS Geri Sayım'"
echo "  - veya paneline sağ tıkla > Paneli Düzenle > Widget'ları Ekle"
echo
echo "Plasma'yı yeniden başlatmak gerekirse: kquitapp6 plasmashell && kstart plasmashell"

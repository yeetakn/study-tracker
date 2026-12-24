#!/usr/bin/env bash
# Removes the YKS countdown plasmoid for the current user.
set -euo pipefail

plugin_id="com.yeetakn.calismadefteri.yks"

if kpackagetool6 --type Plasma/Applet --list 2>/dev/null | grep -q "$plugin_id"; then
    kpackagetool6 --type Plasma/Applet --remove "$plugin_id"
    echo "Kaldırıldı: $plugin_id"
else
    echo "Kurulu değil: $plugin_id"
fi

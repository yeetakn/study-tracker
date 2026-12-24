#!/usr/bin/env bash
# Builds the read-only Rust helper and copies it into the plasmoid package.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cargo build --release --manifest-path "$here/helper/Cargo.toml"

install -Dm755 \
    "$here/helper/target/release/yks-widget-helper" \
    "$here/package/contents/bin/yks-widget-helper"

echo "Yardımcı bileşen hazır: $here/package/contents/bin/yks-widget-helper"

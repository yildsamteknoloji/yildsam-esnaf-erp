#!/usr/bin/env bash
# Kurulum paketini derler: kurulum/yildsam-esnaf-erp_<sürüm>_amd64.deb
set -euo pipefail
cd "$(dirname "$0")"
surum=$(python3 -c 'import json;print(json.load(open("src-tauri/tauri.conf.json"))["version"])')
grep -q "^version = \"$surum\"" src-tauri/Cargo.toml || { echo "Cargo.toml ile tauri.conf.json sürümü farklı" >&2; exit 1; }
# Paketin içinde bu bilgisayarın klasör adları kalmasın.
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$HOME/.cargo=/cargo"$'\x1f'"--remap-path-prefix=$PWD=/kaynak"
npx -y @tauri-apps/cli@2 build --bundles deb
mkdir -p kurulum
cp "src-tauri/target/release/bundle/deb/Yildsam Esnaf ERP_${surum}_amd64.deb" "kurulum/yildsam-esnaf-erp_${surum}_amd64.deb"
echo "kurulum/yildsam-esnaf-erp_${surum}_amd64.deb"

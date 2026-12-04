#!/usr/bin/env bash
# Assemble the published Android ARM64 runtime selected by llama.cpp v1.1.1.
set -euo pipefail
cd "$(dirname "$0")/.."
out=app/build/runtime
cache=${POCKETORCA_DOWNLOAD_CACHE:-"${XDG_CACHE_HOME:-$HOME/.cache}/pocketorca"}
mkdir -p "$cache" "$out"
fetch() {
    local name=$1 url=$2 hash=$3
    if ! echo "$hash  $cache/$name" | sha256sum --check --status; then
        curl --fail --location --retry 2 "$url" -o "$cache/$name.part"
        echo "$hash  $cache/$name.part" | sha256sum -c -
        mv "$cache/$name.part" "$cache/$name"
    fi
}
fetch base.apk https://github.com/PocketOrca/PocketOrca-LLM/releases/download/v1.5.2/PocketOrca-LLM-v1.5.2-release.apk 3d2971211a08baab301e3123ad20499f9b39f848f5b9b6ae726326c2433a1e0e
fetch ll.tar.gz https://github.com/ggml-org/llama.cpp/releases/download/b12977/llama-b12977-bin-android-arm64-snapdragon.tar.gz bf7fc2c1babfb5e51e0d4ead55936a5aa3a2e8376f779f35fdf10e9d57511397
fetch sherpa.aar https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.12.15/sherpa-onnx-1.12.15.aar 6994c53380846107b0363fee02fa9db6176c61c746a2315893c6b01e7f6d4c1d
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unzip -qo "$cache/base.apk" 'lib/arm64-v8a/*' -d "$tmp"
tar xzf "$cache/ll.tar.gz" -C "$tmp"
dst="$tmp/lib/arm64-v8a"
src="$tmp/llama-b12977"
cp "$src/bin/llama-server" "$dst/libllamaserver.so"
cp "$src"/lib/libggml*.so "$src"/lib/libmtmd.so "$src"/lib/libllama{,-common,-server-impl}.so "$dst/"
unzip -p "$cache/sherpa.aar" classes.jar > "$out/sherpa.jar"
mkdir -p "$out/jniLibs/arm64-v8a"
cp "$dst"/* "$out/jniLibs/arm64-v8a/"

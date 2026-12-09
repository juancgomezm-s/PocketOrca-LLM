#!/usr/bin/env bash
# Assemble the published Android ARM64 runtime from llama.cpp.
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
# The upstream release was republished. Keep verified copies of either revision usable.
original=dfc2ad54f1508c3adf02021514fc859e62d26e7093559f2c3fa6f5fbc1f233f1
if ! echo "$original  $cache/base-1.5.3.apk" | sha256sum --check --status 2>/dev/null; then
    fetch base-1.5.3.apk https://github.com/PocketOrca/PocketOrca-LLM/releases/download/v1.5.3/PocketOrca-LLM-v1.5.3-release.apk 27f50fc51856187dac30058e4c924b7613232d16b6f37f0834c6b5b60277545d
fi
fetch ll.tar.gz https://github.com/ggml-org/llama.cpp/releases/download/b13041/llama-b13041-bin-android-arm64-snapdragon.tar.gz 9b350d0260972944794e2a68134ba2ccb1744929e54a1c21b5dc8c0a5f3b01d2
fetch sherpa.aar https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.12.15/sherpa-onnx-1.12.15.aar 6994c53380846107b0363fee02fa9db6176c61c746a2315893c6b01e7f6d4c1d
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unzip -qo "$cache/base-1.5.3.apk" 'lib/arm64-v8a/*' -d "$tmp"
tar xzf "$cache/ll.tar.gz" -C "$tmp"
dst="$tmp/lib/arm64-v8a"
src="$tmp/llama-b13041"
cp "$src/bin/llama-server" "$dst/libllamaserver.so"
cp "$src"/lib/libggml*.so "$src"/lib/libmtmd.so "$src"/lib/libllama{,-common,-server-impl}.so "$dst/"
unzip -p "$cache/sherpa.aar" classes.jar > "$out/sherpa.jar"
mkdir -p "$out/jniLibs/arm64-v8a"
cp "$dst"/* "$out/jniLibs/arm64-v8a/"

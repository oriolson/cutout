#!/bin/sh
set -eu
cd "$(dirname "$0")"

if ! command -v swiftc >/dev/null 2>&1; then
  echo "Swift is required. Install Xcode or the Xcode command line tools." >&2
  exit 1
fi

mkdir -p .build
if [ ! -x .build/cutout ] || [ Cutout.swift -nt .build/cutout ]; then
  echo "Building the local image processor..."
  swiftc -O Cutout.swift -o .build/cutout
fi

exec python3 server.py

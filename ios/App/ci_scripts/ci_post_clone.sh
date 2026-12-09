#!/bin/bash
set -euo pipefail

cd "$CI_PRIMARY_REPOSITORY_PATH"

if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  brew install node
fi

if ! command -v pod >/dev/null; then
  brew install cocoapods
fi

CYPRESS_INSTALL_BINARY=0 npm ci --include=dev
npm run build
npm exec -- cap sync ios

#!/usr/bin/env bash
# spec-build-lab: instala o actualiza el harness en un proyecto.
#
# Uso, desde la carpeta del proyecto:
#   ~/Documents/spec-build-lab/install.sh
# o indicando la carpeta:
#   ~/Documents/spec-build-lab/install.sh ~/Documents/mi-proyecto
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "spec-build-lab necesita Node.js 22.20.0 o más nuevo, y no lo encontré." >&2
  exit 1
fi

exec node "$(dirname "$(readlink -f "$0")")/install.mjs" "$@"

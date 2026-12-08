#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
for file in index.html app.js styles.css sw.js manifest.json icon-192.png icon-512.png icon-blue-192.png icon-blue-512.png radar.js category-explorer.js overview.js overview.css taxonomy.js taxonomy.css planning.js planning.css; do
  test -f "$file"
  cp "$file" "dist/$file"
done
# No copiar documentación, SQL, scripts de sincronización ni archivos de configuración.

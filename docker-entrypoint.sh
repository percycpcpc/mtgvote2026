#!/bin/sh
set -eu
export PORT="${PORT:-3000}"
node ./node_modules/prisma/build/index.js migrate deploy
if [ "${RUN_STARTUP_SEED:-}" = "true" ]; then
  node ./scripts/seed.mjs
fi
exec node server.js

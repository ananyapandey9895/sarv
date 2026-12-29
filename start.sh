#!/bin/sh
# Render free-tier combined start: run the LiveKit agent worker in the
# background and the web server in the foreground (so if it dies the
# container restarts).
npm run agent &
exec node server/index.ts

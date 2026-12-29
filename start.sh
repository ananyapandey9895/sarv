#!/bin/sh
# Render start: the web server places and runs outbound calls in-process
# (server/livekit/agent-session.ts joins the LiveKit room itself), so there is
# no separate LiveKit agent worker. Running a single process keeps the service
# within the free tier's 512Mi RAM.
exec node server/index.ts

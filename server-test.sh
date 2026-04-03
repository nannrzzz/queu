#!/bin/bash
cd /home/jared-nolan/.openclaw/workspace-levi/queu
pkill -f tsx 2>/dev/null
sleep 1
LOG=/home/jared-nolan/.openclaw/workspace-levi/queu/server-test.log
node_modules/.bin/tsx --tsconfig server/tsconfig.json server/index.ts > "$LOG" 2>&1 &
SERVER_PID=$!
sleep 4
HEALTH=$(curl -s http://localhost:3001/api/health 2>&1)
echo "HEALTH: $HEALTH" >> "$LOG"
echo "PID: $SERVER_PID" >> "$LOG"
kill $SERVER_PID 2>/dev/null
cat "$LOG"

#!/usr/bin/env bash
# A test server you can trust: started only on free ports, confirmed to be the process answering, on the code and
# data you meant — and stopped for certain. Written after a day of live tests ran against a server that had never
# restarted ("port in use"), and code was changed in answer to results from the old build.
#
#   scripts/test-server.sh start <data-dir> [port]   # default port 7991; the server also takes port+1
#   scripts/test-server.sh status [port]
#   scripts/test-server.sh stop [port]
#
# Start fails — and says why — if either port is taken, if the server does not come up, or if the process listening
# is not the one this script started. It prints the commit, whether the tree has uncommitted changes, the branch and
# the database it is serving, so a test report can say exactly what it tested. Nothing here calls a model.
set -euo pipefail
cmd=${1:-status}
cd "$(dirname "$0")/.."
RUN=${HEARTH_TEST_RUN_DIR:-${TMPDIR:-/tmp}/hearth-test-server}
mkdir -p "$RUN"

# lsof exits 1 when nothing listens; under pipefail that would end the script silently, so a free port is not an error.
listener() { { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null || true; } | head -1; }
describe() { local pid; pid=$(listener "$1"); [ -n "$pid" ] && echo "port $1: pid $pid ($(tr '\0' ' ' < /proc/$pid/cmdline 2>/dev/null | cut -c1-80))" || echo "port $1: free"; }

case "$cmd" in
  start)
    DATA=${2:?usage: start <data-dir> [port]}
    PORT=${3:-7991}
    [ -d "$DATA" ] || { echo "FAIL: no data directory at $DATA"; exit 1; }
    for p in "$PORT" "$((PORT + 1))"; do
      if [ -n "$(listener "$p")" ]; then echo "FAIL: $(describe "$p") — stop it first (scripts/test-server.sh stop $PORT)"; exit 1; fi
    done
    LOG="$RUN/server-$PORT.log"
    DATA_DIR="$DATA" PORT="$PORT" nohup bun run src/serve.ts > "$LOG" 2>&1 &
    PID=$!
    echo "$PID" > "$RUN/server-$PORT.pid"
    for _ in $(seq 1 60); do
      if ! kill -0 "$PID" 2>/dev/null; then echo "FAIL: the server exited at start"; tail -5 "$LOG"; exit 1; fi
      if grep -q "EADDRINUSE" "$LOG"; then echo "FAIL: port in use"; kill "$PID" 2>/dev/null || true; exit 1; fi
      grep -q "Hearth is lit" "$LOG" && break
      sleep 0.5
    done
    grep -q "Hearth is lit" "$LOG" || { echo "FAIL: not up after 30s"; tail -5 "$LOG"; kill "$PID" 2>/dev/null || true; exit 1; }
    # The process answering must be the one just started (bun may run it as a child of the pid we hold).
    L=$(listener "$PORT")
    if [ "$L" != "$PID" ] && [ "$(ps -o ppid= -p "$L" 2>/dev/null | tr -d ' ')" != "$PID" ]; then
      echo "FAIL: port $PORT answered by pid $L, not the server started ($PID)"; kill "$PID" 2>/dev/null || true; exit 1
    fi
    CODE=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/settings")
    [ "$CODE" = "200" ] || { echo "FAIL: /api/settings answered $CODE"; exit 1; }
    # Untracked files count too: a new source file changes what runs.
    DIRTY=$([ -z "$(git status --porcelain)" ] && echo clean || echo "UNCOMMITTED CHANGES ($(git status --porcelain | wc -l | tr -d ' ') paths)")
    {
      echo "pid=$PID port=$PORT"
      echo "branch=$(git rev-parse --abbrev-ref HEAD) commit=$(git rev-parse --short HEAD) tree=$DIRTY"
      echo "database=$(cd "$DATA" && pwd)/hearth.db"
      echo "started=$(date -u +%FT%TZ)"
    } | tee "$RUN/server-$PORT.info"
    echo "OK"
    ;;
  status)
    PORT=${2:-7991}
    describe "$PORT"; describe "$((PORT + 1))"
    if [ -f "$RUN/server-$PORT.info" ]; then
      L=$(listener "$PORT"); P=$(cat "$RUN/server-$PORT.pid" 2>/dev/null || true)
      if [ -n "$L" ] && { [ "$L" = "$P" ] || [ "$(ps -o ppid= -p "$L" 2>/dev/null | tr -d ' ')" = "$P" ]; }; then
        cat "$RUN/server-$PORT.info"
      else
        echo "STALE record (the server it describes is not the one listening, or nothing is):"; sed 's/^/  /' "$RUN/server-$PORT.info"
      fi
    fi
    ;;
  stop)
    PORT=${2:-7991}
    for p in "$PORT" "$((PORT + 1))"; do
      PIDS=$(lsof -nP -iTCP:"$p" -sTCP:LISTEN -t 2>/dev/null || true)
      for pid in $PIDS; do kill "$pid" 2>/dev/null || true; done
    done
    [ -f "$RUN/server-$PORT.pid" ] && kill "$(cat "$RUN/server-$PORT.pid")" 2>/dev/null || true
    for _ in $(seq 1 20); do [ -z "$(listener "$PORT")$(listener "$((PORT + 1))")" ] && break; sleep 0.25; done
    for p in "$PORT" "$((PORT + 1))"; do
      pid=$(listener "$p"); [ -z "$pid" ] || { kill -9 "$pid" 2>/dev/null || true; sleep 0.5; }
    done
    if [ -n "$(listener "$PORT")$(listener "$((PORT + 1))")" ]; then echo "FAIL: still listening"; describe "$PORT"; exit 1; fi
    rm -f "$RUN/server-$PORT.pid" "$RUN/server-$PORT.info"
    echo "stopped; ports $PORT and $((PORT + 1)) free"
    ;;
  *) echo "usage: $0 start <data-dir> [port] | status [port] | stop [port]"; exit 2 ;;
esac

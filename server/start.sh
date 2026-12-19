#!/bin/bash
# Démarre le serveur Fever en arrière-plan (même méthode que les autres jeux).
cd "$(dirname "$0")"
PORT="${PORT:-5001}"
LOG_DIR="${LOG_DIR:-$(pwd)/logs}"
mkdir -p "$LOG_DIR"
if pgrep -f "$(pwd)/server.js" > /dev/null; then
  echo "Déjà lancé."
  exit 0
fi
nohup bash -c "PORT=$PORT node server.js" > "$LOG_DIR"/fever-server.log 2>&1 &
sleep 1
if curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/ranking | grep -q 200; then
  echo "fever-server lancé sur 127.0.0.1:$PORT (log : $LOG_DIR/fever-server.log)"
else
  echo "Échec du démarrage, voir $LOG_DIR/fever-server.log"
  tail -5 "$LOG_DIR"/fever-server.log
  exit 1
fi

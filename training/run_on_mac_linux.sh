#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "============================================================"
echo "  Room Planner AI Trainer - Zero-Lag Laptop Mode"
echo "  Runs on 4 CPU threads, under 200 MB RAM, no GPU needed."
echo "============================================================"

if command -v python3 >/dev/null 2>&1; then
  PY=python3
elif command -v python >/dev/null 2>&1; then
  PY=python
else
  echo "Python 3 is not installed yet. Install it from https://www.python.org/downloads/ and run this script again."
  exit 1
fi

if ! $PY -c "import numpy" >/dev/null 2>&1; then
  echo "Installing numpy (small one-time download)..."
  $PY -m pip install --user numpy
fi

echo "Training your spatial AI model (usually ~45 to 90 seconds)..."
$PY train_spatial_ai.py --output spatial_civilization_ai.json

echo ""
echo "DONE! Review $(pwd)/spatial_civilization_ai.json before updating the bundled model artifact in source control."

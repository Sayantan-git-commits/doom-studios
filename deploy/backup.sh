#!/usr/bin/env bash
# Accounts, posts, uploads and voices in one file. Finished MP4s are left out: they can be exported again.
set -euo pipefail
keep=/var/backups/doom; mkdir -p "$keep"; chmod 700 "$keep"; now=$(date +%F-%H%M)
# SQLite is copied by its own backup command, so a save in the middle cannot damage the copy.
docker exec doom-studio-1 python -c "
import sqlite3, pathlib
for f in pathlib.Path('/data').glob('*.db'):
    a, b = sqlite3.connect(f), sqlite3.connect(f'{f}.copy'); a.backup(b); b.close(); a.close()"
docker exec doom-studio-1 tar -C /data --exclude='./video-exports' --exclude='./home' --exclude='*.db' --exclude='*.db-wal' --exclude='*.db-shm' -cz . > "$keep/part"
mv "$keep/part" "$keep/doom-$now.tar.gz"
docker exec doom-studio-1 sh -c 'rm -f /data/*.db.copy'
ls -1t "$keep"/doom-*.tar.gz | tail -n +8 | xargs -r rm --
echo "Saved $keep/doom-$now.tar.gz"

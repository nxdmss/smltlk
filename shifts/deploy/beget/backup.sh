#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd -- "$(dirname -- "$0")"
base=/var/lib/smalltalk-vps
cd_archives="$base/archives"
exec 9>"$cd_archives/.lock"
flock -n 9 || exit 1
stamp=$(date -u +%Y%m%dT%H%M%SZ)
temp=$(mktemp -d "$cd_archives/.tmp.XXXXXXXX")
trap 'rm -f -- "$temp/db.age"; rmdir "$temp"' EXIT
python3 -B snapshot.py backup "$base/data" "$temp/db.age" --recipient "$base/recipient.txt"
mv -n "$temp/db.age" "$cd_archives/db-$stamp.age"
find "$cd_archives" -maxdepth 1 -type f -name 'db-????????T??????Z.age' -mtime +14 -delete

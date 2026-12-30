#!/usr/bin/env bash
# Run the pinned copy from the target commit, with its full SHA as argument.
# Only apply CSS releases. Keep the old image and never restore the database.
set -Eeuo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
base=/var/lib/smalltalk-vps
deploy=shifts/deploy/beget
fail() { printf '%s\n' "$*" >&2; exit 1; }

check_live() {
    curl -fsS --noproxy '*' --max-time 10 --retry 3 --resolve "$ST_DOMAIN:443:127.0.0.1" \
        "https://$ST_DOMAIN/health" | python3 -c '
import json, sys
r = json.load(sys.stdin)
sys.exit(0 if r.get("ok") and r.get("login") == "password" and
         r.get("service") == "smalltalk-shifts" and r.get("revision") == sys.argv[1] else 1)
' "$1"
}

activate() {
    ST_REVISION="$1" docker compose --env-file /dev/null -f "$deploy/compose.yaml" --profile public \
        up -d --no-deps --no-build --pull never --wait --wait-timeout 90 app
    check_live "$1"
}

update_ui() {
    (( EUID == 0 )) || fail 'Нужна консоль VPS.'
    cd /opt/smalltalk
    exec 8>/run/smalltalk-vps.lock
    flock -n 8 || fail 'Другая операция уже идёт.'
    next=${1:-}
    [[ "$next" =~ ^[0-9a-f]{40}$ ]] || fail 'Нужна проверенная версия.'
    old=$(git rev-parse HEAD)
    ST_DOMAIN=$(cat "$base/domain")
    export ST_DOMAIN
    [[ "$old" == "$(cat "$base/prepared")" && "$old" == "$(cat "$base/staged")" ]] || fail 'Версии установки отличаются.'
    git diff --quiet HEAD -- . || fail 'В каталоге есть местные изменения.'
    systemctl is-active --quiet smalltalk-backup.timer
    check_live "$old" || fail 'Проверьте работающий сайт.'
    if [[ "$old" == "$next" ]]; then echo "UI_OK $old"; return; fi
    git merge-base --is-ancestor "$old" "$next" || fail 'Неожиданная история версий.'
    git diff --quiet "$old" "$next" -- . ':!shifts/src/app/*.css' ':!shifts/web/index.html' \
        ':!shifts/deploy/beget/update-ui.sh' || fail 'Обновление содержит другие изменения.'

    # Build in isolation, without changing the running checkout or stopping Caddy.
    work=$(mktemp -d)
    trap 'rm -rf -- "$work"' EXIT
    git archive "$next" shifts | tar -xf - -C "$work"
    ST_REVISION="$next" docker compose --env-file /dev/null -f "$work/$deploy/compose.yaml" build app
    systemctl start smalltalk-backup.service
    printf '%s\n' "$next" >"$base/prepared.next"
    printf '%s\n' "$next" >"$base/staged.next"

    trap 'echo "Возврат к предыдущему образу" >&2; activate "$old"' ERR
    activate "$next"
    git merge --ff-only "$next"
    trap - ERR
    mv -f "$base/prepared.next" "$base/prepared"
    mv -f "$base/staged.next" "$base/staged"
    echo "UI_OK $next"
}
update_ui "$@"

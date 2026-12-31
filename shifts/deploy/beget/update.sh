#!/usr/bin/env bash
# Bootstrap from one reviewed SHA. Polling always runs this installed copy.
set -Eeuo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export GIT_TERMINAL_PROMPT=0 GIT_NO_REPLACE_OBJECTS=1
base=/var/lib/smalltalk-vps
deploy=shifts/deploy/beget
remote=https://github.com/nxdmss/smltlk.git
branch=smalltalk-beget
mode=${1:-}
work=
fail() { printf '%s\n' "$*" >&2; exit 1; }

check_live() {
    curl -fsS --noproxy '*' --max-time 10 --retry 3 --resolve "$ST_DOMAIN:443:127.0.0.1" \
        "https://$ST_DOMAIN/health" | python3 -c '
import json, sys
r = json.load(sys.stdin)
sys.exit(0 if r.get("ok") and r.get("service") == "smalltalk-shifts" and
         r.get("login") == "password" and r.get("revision") == sys.argv[1] else 1)
' "$1"
}

activate() {
    ST_REVISION="$1" docker compose --env-file /dev/null -f "$deploy/compose.yaml" --profile public \
        up -d --no-deps --no-build --pull never --wait --wait-timeout 90 app || return 1
    check_live "$1"
}

record_live() {
    local marker
    for marker in prepared staged; do
        printf '%s\n' "$1" >"$base/$marker.new"
        mv -f "$base/$marker.new" "$base/$marker"
    done
    rm -f "$base/update.pending"
}

recover() {
    # HEAD advances only after the new image passes the HTTPS check. An
    # interrupted switch can reconcile the container and both release markers.
    local head from to
    head=$(git rev-parse HEAD)
    read -r from to <"$base/update.pending"
    [[ "$head" == "$from" || "$head" == "$to" ]] || fail 'Проверьте незавершённое обновление.'
    echo "Проверка рабочей версии $head" >&2
    check_live "$head" || activate "$head" || fail 'Не удалось вернуть рабочий контейнер.'
    record_live "$head"
}

cleanup() {
    trap - EXIT
    if [[ -n "$work" ]]; then rm -rf -- "$work"; fi
    if [[ -e "$base/update.pending" ]]; then recover; fi
}

validate_release() {
    git merge-base --is-ancestor "$old" "$next" || fail 'Ветка была переписана. Обновление остановлено.'
    # Reject changes to privileged scripts, dependencies, Docker build inputs,
    # attributes and paths outside the app. No symlinks or submodules.
    python3 - "$old" "$next" "$mode" <<'PY'
import re, subprocess, sys
old, new, mode = sys.argv[1:]
def paths(*args):
    return subprocess.check_output(["git", *args]).split(b"\0")[:-1]
allow = re.compile(rb"shifts/(?:src/(?:[\w-]+/)*[\w.-]+\.(?:ts|tsx|css)|"
                   rb"(?:server|tests)/[\w.-]+\.mjs|web/(?:[\w-]+/)*[\w.-]+\.(?:html|woff2|svg|png|webp|ico)|README\.md)")
bootstrap = {b"shifts/deploy/beget/" + item for item in (
    b"update.sh", b"update-ui.sh", b"README.md", b"smalltalk-update.timer", b"smalltalk-update.service",
    b"test_update.py")}
for path in paths("diff", "--no-renames", "--name-only", "-z", old, new, "--"):
    if not allow.fullmatch(path) and not (mode == "install" and path in bootstrap):
        sys.exit("Manual review required: " + repr(path))
for entry in paths("ls-tree", "-r", "-z", new, "--", "shifts"):
    if not entry.startswith((b"100644 blob ", b"100755 blob ")):
        sys.exit("Unexpected git entry: " + repr(entry))
PY
}

rollout() {
    validate_release
    [[ $(docker image inspect --format '{{index .Config.Labels "com.smalltalk.shifts.tree"}}' "smalltalk-cloud:$old") == "$old" ]] ||
        fail 'Нет предыдущего образа для возврата.'
    # Back off for a failing SHA, but try the next push immediately.
    printf '%s\n' "$next" >"$base/update.attempt"
    work=$(mktemp -d)
    git archive "$next" shifts | tar -xf - -C "$work"
    ST_REVISION="$next" docker compose --env-file /dev/null -f "$work/$deploy/compose.yaml" build app
    systemctl start smalltalk-backup.service
    git diff --quiet HEAD -- .
    [[ $(git rev-parse HEAD) == "$old" ]]
    check_live "$old"
    printf '%s %s\n' "$old" "$next" >"$base/update.tmp"
    mv "$base/update.tmp" "$base/update.pending"
    activate "$next"
    git -c core.hooksPath=/dev/null merge --ff-only "$next"
    record_live "$next"
    rm -f "$base/update.attempt"
    echo "UPDATE_OK $next"

    # Keep one known-good fallback. Do not prune other projects or volumes.
    local previous
    previous=$(cat "$base/update.previous" 2>/dev/null || true)
    printf '%s\n' "$old" >"$base/update.previous"
    if [[ "$previous" =~ ^[0-9a-f]{40}$ && "$previous" != "$old" && "$previous" != "$next" ]]; then
        docker image rm --no-prune "smalltalk-cloud:$previous" || echo 'Пропустили очистку старого образа.' >&2
    fi
}

main() {
    (( EUID == 0 )) || fail 'Нужна консоль VPS.'
    cd /opt/smalltalk
    exec 8>/run/smalltalk-vps.lock
    flock -n 8 || fail 'Другая операция уже идёт.'
    [[ "$mode" == install || "$mode" == poll ]] || fail 'install SHA | poll'
    ST_DOMAIN=$(cat "$base/domain")
    export ST_DOMAIN
    [[ "$ST_DOMAIN" =~ ^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$ && "$ST_DOMAIN" != *..* ]] || fail 'Проверьте домен.'
    git diff --quiet HEAD -- . || fail 'В каталоге есть местные изменения.'
    if [[ -e "$base/update.pending" ]]; then recover; fi
    old=$(git rev-parse HEAD)
    [[ "$old" == "$(cat "$base/prepared")" && "$old" == "$(cat "$base/staged")" ]] || fail 'Версии установки отличаются.'
    if [[ "$mode" == poll ]]; then
        timeout 90 git -c fetch.fsckObjects=true fetch -q --no-recurse-submodules --no-tags "$remote" "refs/heads/$branch"
        next=$(git rev-parse --verify FETCH_HEAD)
        if [[ "$old" == "$next" ]]; then return; fi
        if [[ -s "$base/update.attempt" && $(cat "$base/update.attempt") == "$next" ]] &&
            (( $(date +%s) - $(stat -c %Y "$base/update.attempt") < 1800 )); then return; fi
    else
        next=${2:-}
    fi
    [[ "$next" =~ ^[0-9a-f]{40}$ && $(git rev-parse --verify "$next^{commit}") == "$next" ]] || fail 'Нужен проверенный коммит.'
    systemctl is-active --quiet smalltalk-backup.timer
    check_live "$old" || fail 'Проверьте сайт и HTTPS.'
    trap cleanup EXIT
    if [[ "$old" != "$next" ]]; then rollout; fi
    if [[ "$mode" == install ]]; then
        install -m 0700 "$deploy/update.sh" /usr/local/sbin/smalltalk-update
        install -m 0644 "$deploy/smalltalk-update.service" "$deploy/smalltalk-update.timer" /etc/systemd/system/
        systemctl daemon-reload
        systemctl enable --now smalltalk-update.timer
        systemctl is-active --quiet smalltalk-update.timer
        echo "AUTO_OK $next"
    fi
}
main "$@"

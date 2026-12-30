#!/usr/bin/env bash
# Run only from a reviewed, pinned checkout on a dedicated Ubuntu 24.04 host.
set -Eeuo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
fail() { printf '%s\n' "$*" >&2; exit 1; }
(( EUID == 0 )) || fail "Нужна консоль root."
cd -- "$(dirname -- "$0")"
[[ "$PWD" == /opt/smalltalk/shifts/deploy/beget ]] || fail "Нужен каталог /opt/smalltalk."
base=/var/lib/smalltalk-vps
if [[ -f "$base/domain" ]]; then
    ST_DOMAIN=$(cat "$base/domain")
else
    ST_DOMAIN=${2:-}
fi
[[ "$ST_DOMAIN" =~ ^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$ && "$ST_DOMAIN" != *..* ]] || fail "Укажите домен без https и www после prepare."
export ST_DOMAIN
ST_REVISION=$(git rev-parse HEAD)
export ST_REVISION
git diff --quiet HEAD -- ../.. || fail "Файлы релиза изменены."
exec 8>/run/smalltalk-vps.lock
flock -n 8 || fail "Другая операция уже идёт."
compose() { docker compose --env-file /dev/null -f compose.yaml "$@"; }
control() {
    docker run --rm -it --log-driver none --network none --read-only --cap-drop ALL \
        --security-opt no-new-privileges:true --user 1000:1000 \
        --mount "type=bind,src=$base/data,dst=/data" -e ST_REQUIRE_SECURE=1 \
        "smalltalk-cloud:$ST_REVISION" node server/control.mjs "$@"
}
validate() {
    compose --profile public config -q
    compose --profile public run --rm --no-deps gateway caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
}
# The old EXIT trap could lose its local variable after a failed first setup.
cleanup_legacy_key() {
    local dir
    [[ -s "$base/recipient.txt" ]] || return 0
    for dir in /dev/shm/st-key.????????; do
        [[ -d "$dir" && -O "$dir" && ! -L "$dir" && $(stat -c %a "$dir") == 700 ]] || continue
        [[ -f "$dir/id" && -O "$dir/id" && ! -L "$dir/id" ]] || continue
        if age-keygen -y "$dir/id" 2>/dev/null | cmp -s - "$base/recipient.txt"; then
            rm -- "$dir/id"
            rmdir -- "$dir"
            printf '%s\n' "Временный ключ незавершённой установки удалён."
        fi
    done
}
recovery_key() (
    if [[ -e "$base/recovery.age" ]]; then
        [[ -s "$base/recovery.age" && -s "$base/recipient.txt" ]] || fail "Повреждён комплект ключей. Файлы сохранены."
        printf '%s\n' "Введите сохранённую фразу восстановления."
        age -d "$base/recovery.age" | age-keygen -y | cmp -s - "$base/recipient.txt" || fail "Не удалось проверить ключ. Файлы сохранены."
    else
        [[ ! -e "$base/prepared" && ! -e "$base/staged" && ! -e "$base/data" ]] || fail "Восстановите прежний ключ из копии."
        if compgen -G "$base/archives/*.age" >/dev/null || [[ -s "$base/recovery.pending" ]]; then
            fail "Найдены архивы или незавершённый ключ. Файлы сохранены."
        fi
        cleanup_legacy_key
        rm -f -- "$base/recovery.pending"
        work=$(mktemp -d "$base/.recovery.XXXXXXXX")
        trap 'rm -f -- "$work/key.age" "$work/recipient"; rmdir -- "$work"' EXIT
        printf '%s\n' "Сохраните новую длинную фразу восстановления в менеджере паролей. Введите её дважды и ещё раз для проверки."
        # The plaintext identity only crosses pipes. Do not publish either file until verified.
        for attempt in 1 2 3; do
            if age-keygen 2>/dev/null | age -p -o "$work/key.age"; then
                break
            fi
            (( attempt < 3 )) || fail "Ключ не создан. Повторите prepare."
            rm -f -- "$work/key.age"
            printf '%s\n' "Ключ не создан. Введите фразу заново."
        done
        printf '%s\n' "Проверка ключа. Повторите фразу восстановления."
        age -d "$work/key.age" | age-keygen -y >"$work/recipient" || fail "Проверка не прошла. Повторите prepare."
        [[ -s "$work/recipient" ]] || fail "Пустой получатель. Повторите prepare."
        mv -- "$work/recipient" "$base/recipient.txt"
        mv -- "$work/key.age" "$base/recovery.age"
    fi
    printf '%s\n' "Скопируйте $base/recovery.age за пределы сервера. Это зашифрованный ключ для резервных копий."
)
check_release() {
    [[ -s "$base/prepared" && $(cat "$base/prepared") == "$ST_REVISION" ]] || fail "Сначала выполните prepare."
}
check_app() {
    compose exec -T app node -e '
      const res = await fetch("http://127.0.0.1:3000/health");
      const data = await res.json();
      if (!data.ok || data.login !== "password" || data.revision !== process.env.ST_REVISION) process.exit(1);
      console.log(data);
    ' --input-type=module
}
prepare() {
    if ! grep -qx 'ID=ubuntu' /etc/os-release || ! grep -qx 'VERSION_ID="24.04"' /etc/os-release; then
        fail "Нужна Ubuntu 24.04."
    fi
    [[ ! -e "$base/data" ]] || fail "База уже существует. Повторная установка отключена."
    [[ -z $(ss -H -ltn '( sport = :80 or sport = :443 )') ]] || fail "Порты заняты. Не останавливаю чужие сайты."
    if command -v docker >/dev/null; then
        [[ -z $(docker ps -aq) ]] || fail "На сервере уже есть контейнеры. Нужен отдельный VPS."
    fi
    export DEBIAN_FRONTEND=noninteractive
    apt-get update
    apt-get install -y --no-install-recommends age python3 curl ca-certificates unattended-upgrades
    if ! docker compose version >/dev/null 2>&1; then
        apt-get install -y docker.io docker-compose-v2 docker-buildx
    fi
    systemctl enable --now docker
    docker buildx version
    install -d -m 0700 "$base" "$base/archives"
    printf '%s\n' "$ST_DOMAIN" >"$base/domain"
    install -d -o 1000 -g 1000 -m 0700 "$base/config" "$base/caddy"
    chmod 0644 Caddyfile
    compose --profile public pull gateway
    validate
    compose build --pull app
    recovery_key
    printf '%s\n' "$ST_REVISION" >"$base/prepared"
    ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
    printf '%s\n' "Сервер подготовлен. Приложение ещё не опубликовано."
}
start_private() {
    check_release
    [[ -s "$base/data/smalltalk.sqlite" ]] || fail "Нет данных для запуска."
    [[ -z $(compose --profile public ps -q gateway) ]] || fail "Шлюз уже включён."
    chown 1000:1000 "$base/data" "$base/data/"{smalltalk.sqlite,staff-codes.key,login-index.key}
    if ! python3 - "$base/data/smalltalk.sqlite" <<'PY'
import sqlite3, sys
db = sqlite3.connect("file:" + sys.argv[1] + "?mode=ro", uri=True)
sys.exit(0 if db.execute("SELECT 1 FROM sqlite_schema WHERE name='access_keys'").fetchone() else 1)
PY
    then
        control protect
    fi
    control verify-manager
    compose up --wait --wait-timeout 90 --no-build --pull never -d app
    check_app
    bash backup.sh
    local versions=("$base"/archives/db-*.age)
    printf '%s\n' "Проверяю первую резервную копию. Введите фразу восстановления."
    python3 -B snapshot.py verify /unused "${versions[-1]}" --identity "$base/recovery.age"
    install -m 0644 smalltalk-backup.service smalltalk-backup.timer /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable --now smalltalk-backup.timer
    printf '%s\n' "$ST_REVISION" >"$base/staged"
    printf '%s\n' "Проверьте количество сотрудников, смен, техкарт и заявок. Публичный доступ пока закрыт."
}
case "${1:-}" in
    prepare) prepare ;;
    trial)
        check_release
        python3 -B snapshot.py verify /unused /root/smalltalk-trial.age ;;
    stage)
        check_release
        python3 -B snapshot.py restore "$base/data" /root/smalltalk-final.age
        start_private ;;
    recover)
        check_release
        python3 -B snapshot.py restore "$base/data" /root/backup.age --identity /root/recovery.age
        start_private ;;
    resume) start_private ;;
    rotate) check_release; control rotate-manager ;;
    reset-code) check_release; control reset ;;
    publish)
        check_release
        [[ -s "$base/staged" && $(cat "$base/staged") == "$ST_REVISION" ]] || fail "Сначала нужен stage."
        check_app
        systemctl is-active --quiet smalltalk-backup.timer
        compose --profile public up -d --wait --wait-timeout 90 --no-build --pull never
        printf '%s\n' "Проверьте DNS и выполните check после выпуска сертификата." ;;
    check)
        check_release
        check_app
        systemctl is-active smalltalk-backup.timer
        for host in "$ST_DOMAIN" "www.$ST_DOMAIN"; do
            curl --fail --silent --show-error --noproxy '*' --max-time 10 --resolve "$host:443:127.0.0.1" \
                "https://$host/" -o /dev/null
        done
        curl --fail --silent --show-error --noproxy '*' --max-time 10 --resolve "$ST_DOMAIN:443:127.0.0.1" \
            "https://$ST_DOMAIN/health"
        echo ;;
    *) fail "prepare | trial | stage | resume | publish | check | rotate | reset-code | recover" ;;
esac

#!/usr/bin/env bash
# Installed locally. Only the application build context comes from GitHub.
set -Eeuo pipefail
export PATH="/mingw64/bin:/usr/bin:$PATH"
export MSYS2_ARG_CONV_EXCL='*' MSYS_NO_PATHCONV=1
cd -- "$(dirname -- "$0")"
home=$PWD
mode=$1
remote=https://github.com/nxdmss/smltlk.git
app=smalltalkadmin-app-1
live=smalltalkadmin-pc:1
prev=smalltalkadmin-pc:previous
next=smalltalkadmin-pc:next
domain=$(tr -d '\r\n' < domain.txt)
[[ $domain =~ ^[a-zA-Z0-9.-]+$ ]] || exit 1
export GIT_DIR="mirror.git"
if [[ $mode == auto ]]; then
  export GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never
fi
say() { printf '%s  %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { say "$*"; exit 1; }
as_path() {
  if command -v cygpath >/dev/null 2>&1; then cygpath -u "$1"; else printf '%s\n' "$1"; fi
}
inspect() { docker inspect --format "$1" "$app" | tr -d '\r'; }
current_tree() { inspect '{{ index .Config.Labels "com.smalltalk.shifts.tree" }}'; }
restart_app() {
  (cd -- "$root" && docker compose -p smalltalkadmin -f compose.yaml up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 90 app)
}
local_health() {
  curl --noproxy '*' -fsS --max-time 6 'http://127.0.0.1:18084/health'
}
https_health() {
  curl --noproxy '*' -fsS --max-time 7 --resolve "$domain:443:127.0.0.1" "https://$domain/health"
}
matches_build() {
  local data=$1
  [[ $data == *'"service":"smalltalk-shifts"'* && $data == *'"ok":true'* && $data == *"\"revision\":\"$tree\""* ]]
}
verify_update() {
  local result
  for attempt in 1 2 3 4 5; do
    if result=$(local_health 2>/dev/null) && matches_build "$result"; then
      if [[ $had_tls == no ]]; then return 0; fi
      if result=$(https_health 2>/dev/null) && matches_build "$result"; then return 0; fi
    fi
    sleep 2
  done
  return 1
}
restore() {
  say 'Rolling back Small Talk...'
  docker image tag "$prev" "$live" && restart_app && local_health >/dev/null || return 1
  rm -f -- "$home/pending"
  say 'Previous version restored.'
}
stage=''
cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  set +e
  if [[ -s pending && $switching == yes ]]; then
    restore || say 'ROLLBACK FAILED. See Docker Desktop and run UPDATE.cmd.'
    rc=1
  fi
  if [[ -n $stage && $stage == "$home"/build.* ]]; then rm -rf -- "$stage"; fi
  rmdir -- "$home/running" 2>/dev/null || true
  if ((rc!=0)); then say 'UPDATE FAILED. See the messages above.'; fi
  exit "$rc"
}
if ! mkdir running 2>/dev/null; then
  if [[ -n $(find running -maxdepth 0 -mmin +35 -print 2>/dev/null) ]]; then
    rmdir running && mkdir running || exit 0
  else say 'Another check is running.'; exit 0; fi
fi
switching=no
trap cleanup EXIT
trap 'exit 1' INT TERM
if [[ $mode == auto ]]; then
  if [[ -f auto.log && $(wc -c <auto.log) -gt 1048576 ]]; then mv -f auto.log auto.old.log; fi
  exec >>auto.log 2>&1
fi
date '+%Y-%m-%d %H:%M:%S' > last-check.txt
docker info >/dev/null 2>&1 || die 'Docker Desktop is not ready.'
if [[ -s pending ]]; then
  root=$(cat pending)
  [[ -f $root/compose.yaml ]] || die 'Cannot find the previous app directory.'
  restore || die 'Recovery failed.'
fi
[[ $(inspect '{{.State.Running}}') == true ]] || die 'Small Talk is stopped. Start the existing app first.'
[[ $(inspect '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}') == smalltalkadmin_schedule ]] || die 'Cannot find the installed schedule volume.'
if [[ ! -f $GIT_DIR/HEAD ]]; then git init --quiet --bare "$GIT_DIR"; fi
# Use Git Credential Manager when the repository becomes private. No tokens on disk here.
commit=$(git -c credential.https://github.com.username=nxdmss -c http.lowSpeedLimit=100 -c http.lowSpeedTime=45 ls-remote --exit-code "$remote" refs/heads/main | cut -f1 | tr -d '\r') || die 'GitHub unavailable. Run UPDATE.cmd to sign in if the repo is private.'
[[ $commit =~ ^[0-9a-f]{40}$ ]] || die 'No main branch.'
if [[ $(git rev-parse --verify refs/heads/st-main 2>/dev/null || true) != "$commit" ]]; then
  git -c credential.https://github.com.username=nxdmss -c http.lowSpeedLimit=100 -c http.lowSpeedTime=45 fetch --quiet --no-tags --depth=1 "$remote" '+refs/heads/main:refs/heads/st-main'
fi
commit=$(git rev-parse --verify refs/heads/st-main)
tree=$(git rev-parse --verify "$commit:shifts")
[[ $(git cat-file -t "$tree") == tree ]] || die 'Missing shifts directory.'
active=$(current_tree)
if [[ $active == "$tree" ]]; then
  if [[ $mode != auto ]]; then say "Already current: $commit"; fi
  exit 0
fi
if [[ $mode == auto && -e failed && $(cat failed) == "$tree" && -n $(find failed -maxdepth 0 -mmin -15 -print) ]]; then exit 0; fi
say "New shifts version: $commit"
root=$(as_path "$(inspect '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}')")
if [[ ! -f $root/compose.yaml ]]; then
  source_dir=$(inspect '{{range .Mounts}}{{if eq .Destination "/backups"}}{{.Source}}{{end}}{{end}}')
  root=$(dirname -- "$(as_path "$source_dir")")
fi
[[ -f $root/compose.yaml ]] || die 'Missing original compose.yaml.'
original=$(inspect '{{.Image}}')
[[ $original == sha256:* ]] || die 'Unknown current image.'
printf '%s\n' "$tree" >failed
stage=$(mktemp -d "$home/build.XXXXXXXX")
# Reject symbolic links and submodules. No host scripts or compose files from GitHub are executed.
modes=$(git ls-tree -r "$tree" | cut -d' ' -f1 | sort -u)
while IFS= read -r m; do [[ $m == 100644 || $m == 100755 ]] || die 'Unsupported entry in shifts.'; done <<<"$modes"
git archive --format=tar "$tree" -- src server tests web licenses package.json package-lock.json build.mjs tsconfig.json | tar -xf - -C "$stage"
cp -- "$home/Build.Dockerfile" "$stage/Dockerfile"
say 'Building and testing while the old version runs...'
(cd -- "$stage" && docker build --pull=false --build-arg "ST_DOMAIN=$domain" --build-arg "ST_REVISION=$tree" -t "$next" .)
[[ $(inspect '{{.Image}}') == "$original" && $(inspect '{{.State.Running}}') == true ]] || die 'Installed app changed during build.'
had_tls=no
if https_health 2>/dev/null | grep -q 'smalltalk-shifts'; then had_tls=yes; fi
say 'Backing up the schedule...'
docker exec "$app" node server/control.mjs backup
docker image tag "$original" "$prev"
printf '%s\n' "$root" > pending.new
mv -f pending.new pending
switching=yes
docker image tag "$next" "$live"
say 'Switching only the shifts app...'
restart_app
verify_update || die 'Health check failed.'
rm -f -- pending
switching=no
rm -f -- failed
printf '%s  %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$commit" > deployed.txt
say "UPDATE OK  $commit"
if [[ $had_tls != yes ]]; then say 'Local app is healthy. HTTPS was unavailable before deployment.'; fi

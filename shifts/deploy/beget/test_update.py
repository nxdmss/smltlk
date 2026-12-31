"""Run the pinned bootstrap and the installed timer against a temporary shallow clone."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

DEPLOY = Path(__file__).resolve().parent
REL = Path("shifts/deploy/beget")


class Updates(unittest.TestCase):
    def git(self, *args, clone=False):
        return subprocess.check_output(["git", *args], cwd=self.site if clone else self.origin,
                                       text=True, env=self.env).strip()

    def commit(self):
        self.git("add", "-A")
        self.git("-c", "user.name=Test", "-c", "user.email=test@localhost", "commit", "-qm", "test")
        return self.git("rev-parse", "HEAD")

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        self.origin, self.site, self.state, tools = [base / x for x in ("origin", "site", "state", "bin")]
        self.env = dict(os.environ, HOME=str(base), STATE=str(self.state), GIT_CONFIG_NOSYSTEM="1")
        self.state.mkdir()
        (self.state / "domain").write_text("example.org\n")
        tools.mkdir()
        self.executable = tools / "smalltalk-update"
        self.units = base / "units"
        self.units.mkdir()
        (self.origin / REL).mkdir(parents=True)
        self.git("init", "-q", "-b", "smalltalk-beget")
        shutil.copy(DEPLOY / "compose.yaml", self.origin / REL)
        self.source = self.origin / "shifts/src/app.tsx"
        self.source.parent.mkdir()
        self.source.write_text("original")
        self.old = self.commit()
        self.git("clone", "--quiet", "--single-branch", "--depth", "1", self.origin.as_uri(), str(self.site))
        for marker in ("live", "prepared", "staged"):
            (self.state / marker).write_text(self.old + "\n")

        # Use the same code in both the bootstrap and the installed copy.
        script = (DEPLOY / "update.sh").read_text()
        for real, local in [
            ("(( EUID == 0 ))", "true"), ("export PATH=", f"export PATH={tools}:"),
            ("/opt/smalltalk", self.site), ("/var/lib/smalltalk-vps", self.state),
            ("/run/smalltalk-vps.lock", base / "lock"), ("/etc/systemd/system", self.units),
            ("/usr/local/sbin/smalltalk-update", self.executable),
            ("https://github.com/nxdmss/smltlk.git", self.origin.as_uri()),
        ]:
            self.assertIn(real, script)
            script = script.replace(real, str(local))
        (self.origin / REL / "update.sh").write_text(script)
        for unit in ("smalltalk-update.service", "smalltalk-update.timer"):
            shutil.copy(DEPLOY / unit, self.origin / REL)
        self.source.write_text("first update")
        self.new = self.commit()
        for name, body in {
            "docker": """
if [[ $1 == image ]]; then
    if [[ $2 == inspect ]]; then echo "${!#}" | cut -d: -f2; fi
    exit 0
fi
[[ "$1" == compose && "$4" == -f && -s "$5" ]]
if [[ -n ${COMPOSE_TEST:-} ]]; then "$COMPOSE_TEST" --env-file /dev/null -f "$5" config -q; fi
if [[ $6 == build ]]; then
    [[ "$7" == app && -s "$(dirname "$5")/../../src/app.tsx" && "$MODE" != build ]]
else
    [[ "$*" == *" --no-deps "* && "${!#}" == app ]]
    echo "$ST_REVISION" > "$STATE/live"
    [[ "$MODE" != start || "$ST_REVISION" == "$(cat "$STATE/staged")" ]]
fi""",
            "systemctl": '[[ "$1" != start || "$MODE" != backup ]]',
            "curl": """
rev=$(cat "$STATE/live")
if [[ "$MODE" == health && "$rev" != "$(cat "$STATE/staged")" ]]; then rev=wrong; fi
printf '{"ok":true,"login":"password","service":"smalltalk-shifts","revision":"%s"}' "$rev"
""",
        }.items():
            file = tools / name
            file.write_text('#!/bin/bash\nset -eu\necho "' + name + ' $*" >>"$STATE/events"\n' + body + "\n")
            file.chmod(0o700)

    def invoke(self, expected, mode="normal", install=False, success=True):
        events = self.state / "events"
        events.write_text("")
        if install:
            command = ["bash", "-c", 'set -o pipefail; r=' + self.new +
                       ' && git fetch origin "$r" && git show "$r:shifts/deploy/beget/update.sh" | bash -s -- install "$r"']
        else:
            command = ["bash", str(self.executable), "poll"]
        result = subprocess.run(command, cwd=self.site, text=True, timeout=30,
                                env=dict(self.env, MODE=mode), capture_output=True)
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)
        if install:
            self.assertEqual("AUTO_OK" in result.stdout, success)
        self.assertEqual(self.git("rev-parse", "HEAD", clone=True), expected)
        for name in ("live", "prepared", "staged"):
            self.assertEqual((self.state / name).read_text().strip(), expected)
        return events.read_text()

    def test_pinned_rollout_and_recovery(self):
        for problem in ("build", "backup", "start", "health"):
            log = self.invoke(self.old, problem, install=True, success=False)
            self.assertEqual(log.count(" up -d "), 2 if problem in ("start", "health") else 0)
            self.assertFalse(self.executable.exists())
        log = self.invoke(self.new, install=True)
        self.assertLess(log.index("build app"), log.index("start smalltalk-backup.service"))
        self.assertLess(log.index("start smalltalk-backup.service"), log.index(" up -d "))
        self.assertIn("enable --now smalltalk-update.timer", log)
        self.assertTrue((self.units / "smalltalk-update.timer").is_file())
        self.assertNotIn("docker", self.invoke(self.new, install=True))
        self.assertNotIn("docker", self.invoke(self.new))
        self.source.write_text("later")
        later = self.commit()
        self.invoke(self.new, "health", success=False)
        self.assertNotIn("docker", self.invoke(self.new))
        (self.state / "update.pending").write_text(f"{self.new} {later}\n")
        (self.state / "live").write_text(later + "\n")
        self.assertEqual(self.invoke(self.new).count(" up -d "), 1)
        self.source.write_text("fixed")
        self.assertEqual(self.invoke(self.commit()).count(" up -d "), 1)

    def test_poll_rejects_host_changes_and_symlinks(self):
        self.invoke(self.new, install=True)
        for path in ["shifts/Dockerfile", str(REL / "update.sh"), "shifts/package.json", "shifts/src/redirect.ts"]:
            self.git("restore", "--source", self.new, "--staged", "--worktree", ".")
            item = self.origin / path
            if path.endswith(".ts"):
                item.symlink_to("../Dockerfile")
            else:
                item.write_text("unreviewed")
            self.commit()
            self.assertNotIn("docker", self.invoke(self.new, success=False))


if __name__ == "__main__":
    unittest.main()

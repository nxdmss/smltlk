"""Exercise copies on a disposable DB, including a committed row still in WAL."""
import io
import tarfile
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unittest

import snapshot as snap


class TestSnapshot(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "source"
        self.dest = self.root / "new"
        self.source.mkdir()
        for key in snap.KEYS:
            (self.source / key).write_bytes(os.urandom(32))
        self.db = sqlite3.connect(self.source / snap.DB)
        self.addCleanup(self.db.close)
        self.db.executescript("""
          PRAGMA journal_mode=WAL;
          CREATE TABLE accounts(uid);
          INSERT INTO accounts VALUES('manager');
          CREATE TABLE roster(id,version,content);
          INSERT INTO roster VALUES(1,7,'{"people":[{},{}],"live":[1],"drafts":{}}');
          CREATE TABLE pin_sessions(hash);
          INSERT INTO pin_sessions VALUES('expired');
          CREATE TABLE supply_catalog(id,version);
          INSERT INTO supply_catalog VALUES(1,12);
          CREATE TABLE supply_reports(id,contents);
          INSERT INTO supply_reports VALUES(2,'private-test-order');
          CREATE TABLE recipe_book(id,content);
          INSERT INTO recipe_book VALUES(1,'{"cards":[{}]}');
        """)

    def test_rehearsal_final_and_restore(self):
        trial, info = snap.pack(self.source, "trial")
        self.assertEqual(info, snap.unpack(trial))
        with self.assertRaises(ValueError):
            snap.unpack(trial, self.dest)
        self.assertFalse(self.dest.exists())
        self.assertEqual(self.db.execute("SELECT count(*) FROM pin_sessions").fetchone()[0], 1)
        self.db.close()
        final, info = snap.pack(self.source, "final")
        self.assertEqual(info, snap.unpack(final, self.dest))
        with self.assertRaises(ValueError):
            snap.unpack(final, self.dest)
        for key in snap.KEYS:
            self.assertEqual((self.source / key).read_bytes(), (self.dest / key).read_bytes())
        self.assertEqual(info["stats"]["reports"], 1)
        self.assertEqual(info["stats"]["recipes"], 1)
        self.assertEqual(info["stats"]["version"], 7)
        with snap.connect(self.dest / snap.DB) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM pin_sessions").fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT contents FROM supply_reports").fetchone()[0], "private-test-order")

    def test_missing_key_and_invalid_files(self):
        packed = io.BytesIO()
        with tarfile.open(fileobj=packed, mode="w") as archive:
            archive.addfile(tarfile.TarInfo("../not-accepted"))
        with self.assertRaises(ValueError):
            snap.unpack(packed.getvalue(), self.dest)
        (self.source / snap.KEYS[0]).unlink()
        with self.assertRaises(FileNotFoundError):
            snap.pack(self.source, "final")
        self.assertFalse(self.dest.exists())

    def test_encrypted_recovery_and_damage(self):
        self.db.executescript("CREATE TABLE access_keys(uid); INSERT INTO access_keys VALUES('manager');")
        archive = self.root / "daily.age"
        identity = self.root / "test.key"
        recipient = self.root / "public"
        subprocess.run(["age-keygen", "-o", identity], check=True, stderr=subprocess.PIPE)
        recipient.write_bytes(subprocess.check_output(["age-keygen", "-y", identity]))
        info = snap.run("backup", self.source, archive, recipient=recipient)
        encrypted = archive.read_bytes()
        self.assertNotIn(b"private-test-order", encrypted)
        self.assertEqual(info, snap.run("restore", self.dest, archive, identity=identity))
        archive.write_bytes(encrypted[:-1])
        with self.assertRaises(subprocess.CalledProcessError):
            snap.run("restore", self.root / "bad", archive, identity=identity)
        self.assertFalse((self.root / "bad").exists())


if __name__ == "__main__":
    unittest.main()

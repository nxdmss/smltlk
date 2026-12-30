"""Small Talk portable snapshot. All plaintext staging goes to tmpfs."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile
from contextlib import closing
from datetime import datetime, timezone

DB = "smalltalk.sqlite"
KEYS = ("login-index.key", "staff-codes.key")
MAX_DB = 128 * 1024 * 1024
MAX_BUNDLE = MAX_DB + 2 * 1024 * 1024


def check(ok, message):
    if not ok:
        raise ValueError(message)


def connect(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=10)


def inspect(path, clear=False):
    with closing(sqlite3.connect(path)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        check(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], "SQLite повреждена")
        check(not db.execute("PRAGMA foreign_key_check").fetchone(), "Нарушена связь данных")
        check(db.execute("SELECT 1 FROM accounts WHERE uid='manager'").fetchone(), "Нет администратора")
        version, content = db.execute("SELECT version,content FROM roster WHERE id=1").fetchone()
        roster = json.loads(content)
        protected = bool(db.execute("SELECT 1 FROM sqlite_schema WHERE name='access_keys' AND type='table'").fetchone())
        if protected:
            check(db.execute("SELECT 1 FROM access_keys WHERE uid='manager'").fetchone(), "Не задан пароль")
        if clear:
            db.execute("PRAGMA journal_mode=DELETE")
            db.execute("PRAGMA secure_delete=ON")
            db.execute("DELETE FROM pin_sessions")
            db.commit()
        check(not db.execute("SELECT 1 FROM pin_sessions").fetchone(), "В копии остались сеансы")
        recipes = db.execute("SELECT content FROM recipe_book WHERE id=1").fetchone()
        return dict(version=version, staff=sum(not p.get("archived") for p in roster["people"]),
                    shifts=len(roster["live"]), drafts=len(roster["drafts"]), protected=protected,
                    recipes=len(json.loads(recipes[0])["cards"]) if recipes else 0,
                    products=db.execute("SELECT version FROM supply_catalog WHERE id=1").fetchone()[0],
                    reports=db.execute("SELECT count(*) FROM supply_reports").fetchone()[0])


def pack(data, purpose):
    path = data / DB
    check(path.is_file() and 0 < path.stat().st_size <= MAX_DB, "Проверьте размер базы")
    keys = {k: (data / k).read_bytes() for k in KEYS}
    check(all(len(k) == 32 for k in keys.values()), "Проверьте оба ключа установки")
    with tempfile.TemporaryDirectory(dir="/dev/shm") as temp:
        tmp = Path(temp)
        target = tmp / DB
        if purpose == "final":
            # The operator has stopped the app. A WAL can remain on an unclean
            # shutdown. Replay it in RAM, never modify the original volume.
            check(not Path(str(path) + "-journal").exists(), "Завершите запись базы")
            for suffix in ("", "-wal"):
                source = data / (DB + suffix)
                if source.exists():
                    shutil.copyfile(source, tmp / ("offline.sqlite" + suffix))
            path = tmp / "offline.sqlite"
        with closing(connect(path)) as src, closing(sqlite3.connect(target)) as dst:
            src.backup(dst, pages=512)
        stats = inspect(target, clear=True)
        check(target.stat().st_size <= MAX_DB, "Копия слишком большая")
        if purpose == "backup":
            check(stats["protected"], "Защищённый вход не включён")
        meta = dict(format="smalltalk-v1", purpose=purpose, created=datetime.now(timezone.utc).isoformat(), stats=stats)
        stream = io.BytesIO()
        with tarfile.open(fileobj=stream, mode="w") as archive:
            for name, value in {**keys, "manifest.json": json.dumps(meta).encode(), DB: target.read_bytes()}.items():
                entry = tarfile.TarInfo(name)
                entry.size, entry.mode = len(value), 0o600
                archive.addfile(entry, io.BytesIO(value))
        return stream.getvalue(), meta


def unpack(raw, dest=None):
    sizes = {DB: MAX_DB, **{k: 32 for k in KEYS}, "manifest.json": 4096}
    check(len(raw) <= MAX_BUNDLE, "Слишком большая копия")
    if dest is not None:
        check(not os.path.lexists(dest), "Папка базы уже существует. Перезапись запрещена")
    # Read only four fixed regular files. Never trust paths or permissions in tar.
    with tempfile.TemporaryDirectory(dir="/dev/shm") as temp:
        tmp = Path(temp)
        with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as archive:
            for item in archive:
                check(item.isreg() and item.name in sizes and 0 < item.size <= sizes.pop(item.name),
                      "Неожиданный файл в копии")
                content = archive.extractfile(item).read()
                check(len(content) == item.size, "Обрезанная копия")
                (tmp / item.name).write_bytes(content)
        check(not sizes and all((tmp / k).stat().st_size == 32 for k in KEYS), "Копия неполная")
        meta = json.loads((tmp / "manifest.json").read_bytes())
        check(meta["format"] == "smalltalk-v1" and meta["purpose"] in ("trial", "final", "backup"),
              "Неизвестный формат")
        check(inspect(tmp / DB) == meta["stats"], "Данные не совпадают с описанием")
        if dest is not None:
            check(meta["purpose"] != "trial", "Пробная копия только для проверки")
            stage = Path(tempfile.mkdtemp(dir=dest.parent, prefix=".restore-"))
            try:
                for name in (DB, *KEYS):
                    shutil.copyfile(tmp / name, stage / name)
                    (stage / name).chmod(0o600)
                check(inspect(stage / DB) == meta["stats"], "Ошибка записи")
                check(not os.path.lexists(dest), "Папка занята")
                stage.rename(dest)
            finally:
                if stage.exists():
                    shutil.rmtree(stage)
        return meta


def run(op, folder, archive, identity=None, recipient=None):
    if op in ("trial", "final", "backup"):
        check(not archive.exists(), "Такой файл уже есть")
        check(bool(recipient) == (op == "backup"), "Проверьте ключ для шифрования")
        payload, meta = pack(folder, op)
        command = ["age", "-R", recipient] if recipient else ["age", "-p"]
        encrypted = subprocess.run(command, input=payload, stdout=subprocess.PIPE, check=True).stdout
        check(encrypted.startswith(b"age-encryption.org/v1\n"), "Не удалось зашифровать")
        with archive.open("xb") as out:
            out.write(encrypted)
            out.flush()
            os.fsync(out.fileno())
        print("SHA256", hashlib.sha256(encrypted).hexdigest())
    else:
        check(archive.stat().st_size <= MAX_BUNDLE, "Слишком большая копия")
        cmd = ["age", "-d"] + (["-i", identity] if identity else []) + [archive]
        raw = subprocess.run(cmd, stdout=subprocess.PIPE, check=True).stdout
        meta = unpack(raw, folder if op == "restore" else None)
    print(json.dumps(meta, ensure_ascii=False))
    return meta


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("op", choices=["trial", "final", "backup", "verify", "restore"])
    parser.add_argument("folder", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--identity", type=Path)
    parser.add_argument("--recipient", type=Path)
    args = parser.parse_args()
    try:
        run(**vars(args))
    except (ValueError, sqlite3.Error, OSError, tarfile.TarError, subprocess.CalledProcessError) as err:
        raise SystemExit(f"Остановлено. {err}") from None

import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { store, LOCAL, PUBLIC } from "./store.mjs";
import { loadSchedule } from "./import.mjs";

const db = store(),
  files = resolve(process.env.ST_IMPORT || "./import"),
  backupFolder = resolve(process.env.ST_BACKUPS || "./backups");
let rl,
  hidden = false;
function input() {
  if (!rl) {
    const terminal = !!process.stdin.isTTY;
    const out = new Writable({
      write(chunk, enc, next) {
        if (!hidden) process.stdout.write(chunk);
        next();
      },
    });
    rl = createInterface({
      input: process.stdin,
      output: out,
      terminal,
      historySize: 0,
    });
    rl.on("SIGINT", () => {
      process.exitCode = 1;
      rl.close();
    });
  }
  return rl;
}
async function secret(label) {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error("Нужна личная интерактивная консоль.");
  const reader = input();
  process.stdout.write(label + " (ввод скрыт) > ");
  hidden = true;
  try {
    return (await reader.question("")).trim();
  } finally {
    hidden = false;
    process.stdout.write("\n");
  }
}
async function pin(name) {
  const one = (label) => secret(label + " · 3 цифры");
  for (;;) {
    const value = await one(name);
    if (!/^\d{3}$/.test(value)) {
      console.log("Нужно три цифры.");
      continue;
    }
    if (value === (await one("Повторите код"))) return value;
    console.log("Коды не совпадают.");
  }
}
function info(data, source) {
  console.log(
    source +
      " · Сотрудников " +
      data.people.filter((p) => !p.archived).length +
      " · Назначений " +
      data.live.length +
      " · Недель в черновике " +
      Object.keys(data.drafts).length,
  );
}
function manualBackup() {
  console.log("Копия сохранена в backups/" + db.backup());
}
function startFile() {
  const file = join(files, "smalltalk-roster.json");
  if (existsSync(file)) return file;
  const found = readdirSync(files).filter((f) => /\.json$/i.test(f));
  if (found.length === 1) return join(files, found[0]);
  if (found.length > 1)
    throw Error(
      "Оставьте в папке import один экспорт с именем smalltalk-roster.json.",
    );
}
async function setup() {
  const row = db.read();
  if (row) {
    info(
      JSON.parse(row.content),
      "Существующая база сохранена. Версия " + row.version,
    );
    return;
  }
  const file = startFile();
  if (!file) {
    console.log(
      "В папке import нет файла переноса. Чтобы сохранить последние изменения, скачайте график под администратором и положите JSON в import.",
    );
    if (
      (
        await input().question(
          "Создать пустой график? Введите 1 для старта без переноса или Enter для выхода > ",
        )
      ).trim() !== "1"
    )
      throw Error("После копирования экспорта снова запустите START.cmd.");
  }
  const schedule = loadSchedule(file);
  info(schedule.data, schedule.source);
  console.log(
    "Задайте коды сайта. Не используйте коды от кассы, банка или телефона.",
  );
  const admin = await pin("Администратор");
  let own;
  do {
    own = await pin(
      schedule.data.people.find((p) => p.id === "p0")?.name || "Сотрудник",
    );
    if (own === admin) console.log("Нужны два разных кода.");
  } while (admin === own);
  db.init(schedule, admin, own);
  manualBackup();
}
async function action(op) {
  if (op === "setup") return setup();
  if (op === "restore") {
    const versions = readdirSync(backupFolder)
      .filter((name) => /^(daily|manual)-[\dTZ.\-]+\.sqlite$/.test(name))
      .sort()
      .reverse();
    if (!versions.length) throw Error("В backups нет подходящих файлов.");
    versions.forEach((v, i) => console.log(i + 1 + "   " + v));
    const choice = Number(
      await input().question("Номер копии, Enter для выхода > "),
    );
    if (!choice) return;
    const file = versions[choice - 1];
    if (!file) throw Error("Нет такой копии.");
    if (
      (await input().question(
        "Восстановить " +
          file +
          " и завершить сеансы? Для подтверждения введите RESTORE > ",
      )) !== "RESTORE"
    )
      return;
    if (db.read()) manualBackup();
    db.restore(join(backupFolder, file));
    console.log("Готово. Запустите START.cmd.");
    return;
  }
  if (!db.read()) throw Error("Сначала запустите START.cmd.");
  if (op === "verify-manager") {
    if (!db.ready()) throw Error("Сначала настройте пароль.");
    const code = await secret("Код администратора");
    const password = await secret("Пароль администратора");
    const { session, view } = await db.passwordLogin({ pin: code, password }, PUBLIC);
    db.perform({ session, origin: PUBLIC }, "logout", {});
    if (!view.admin) throw Error("Нужна учётная запись администратора.");
    console.log("Вход администратора проверен. Тестовый сеанс закрыт.");
    return;
  }
  if (op === "protect" || op === "rotate-manager") {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw Error("Нужна личная интерактивная консоль.");
    const password = db.protect(op === "rotate-manager");
    console.log("Сохраните пароль администратора в менеджере паролей. Он показывается один раз.");
    console.log(password);
    console.log("Для входа нужен также действующий трёхзначный код.");
    return;
  }
  if (op === "enroll") {
    // Accept the code on stdin, never as a process argument.
    let code = "";
    if (process.stdin.isTTY) code = await pin("Код сотрудника");
    else {
      for await (const chunk of process.stdin) {
        code += chunk;
        if (code.length > 32) throw Error("Укажите один код.");
      }
    }
    const name = db.enroll(process.argv[3], code.trim());
    console.log("Вход подключён · " + name);
    return;
  }
  if (op === "local") {
    console.log(LOCAL + "/");
    return;
  }
  if (op === "admin") {
    console.log(PUBLIC + "/");
    return;
  }
  if (op === "backup") return manualBackup();
  if (op === "reset") {
    const newPin = await pin("Новый код администратора");
    db.reset("manager", newPin);
    console.log("Код изменён. Войдите с новым кодом.");
    return;
  }
  if (op === "import") {
    const file = startFile();
    if (!file) throw Error("Положите один JSON в папку import.");
    const next = loadSchedule(file);
    info(next.data, next.source);
    console.log(
      "Это заменит локальный график и команду. Активные сеансы завершатся. Сохранятся только коды администратора и первого сотрудника.",
    );
    if (
      (await input().question(
        "Создать копию и заменить данные? Введите IMPORT > ",
      )) !== "IMPORT"
    )
      return;
    manualBackup();
    db.migrate(next);
    console.log(
      "Готово. Запустите START.cmd, затем заново настройте коды сотрудников.",
    );
    return;
  }
  throw Error("Неверная команда.");
}
try {
  await action(process.argv[2]);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rl?.close();
  db.close();
}

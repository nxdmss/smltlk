import { useState } from "react";
import {
  ArrowLeft, ArrowUpRight, BookOpen, ChevronRight, CircleHelp, ClipboardList,
  GraduationCap, KeyRound, LogOut, Menu, Settings, UsersRound, Wallet, type LucideIcon,
} from "lucide-react";
import type { Destination, Role } from "./navigation";
import { Modal } from "./ui";

type Props = {
  role: Role;
  name: string;
  job?: string;
  busy: boolean;
  go: (to: Destination) => void;
  settings: () => void;
  password?: () => void;
  logout: () => void;
  active: boolean;
};
type Tip = [Destination, string, string];

function tips(role: Role): Tip[] {
  if (role === "buyer") return [
    ["requests", "Отчёты точек", "Выбери дату и раздел. Нажми на время под точкой, чтобы открыть заявку."],
    ["history", "Найти заявку", "В «Истории» выбери точку и дату."],
    ["schedule", "Смены команды", "Выбери месяц и точку. Вид графика меняется через «…»."],
    ["settings", "Товары и поставщики", "Списки для закупок можно изменить через меню ☰."],
  ];
  const book: Tip = ["techcards", "Библиотека", "В «Напитках» собраны рецепты, в «Еде» — состав и сроки хранения продуктов."];
  const rules: Tip = ["regulations", "Регламент", "В «Библиотеке» открой «Регламент» и выбери свою зону. Правило 10 минут общее для кассира и бариста."];
  const study: Tip = ["training", "Обучение", "Нажми на номер на карте, чтобы посмотреть уроки уровня. Кнопка «К моему уровню» вернёт к текущему заданию. После экзамена покажи навыки наставнику."];
  if (role === "admin") return [
    ["calculator", "Расчёт смен", "Калькулятор → месяц → пожелания, например «Умар вых 9» → «Рассчитать». Правки пожеланий обновят расчёт."],
    ["schedule", "Правки и публикация", "Нажми на смену для правки. Команда увидит изменения после публикации."],
    ["schedule", "Вид графика", "«…» переключает плитки и таблицу. Э — эспрессо, К — касса, ★ — старший бариста."],
    ["team", "Сотрудники", "Нажми на имя в «Команде», чтобы задать должность и приоритетную точку."],
    ["payroll", "Зарплаты", "«Команда» → «Зарплаты» → месяц. Ставка — в карточке сотрудника."],
    ["requests", "Заявки", "Здесь входящие и отчёт по точкам. Нажми на ползунки для настройки товаров и поставщиков."],
    book, rules, study,
  ];
  return [
    ["schedule", "Мои смены", "Нажми на смену для подробностей и обмена. Логотип возвращает к сегодняшнему дню."],
    role === "management"
      ? ["team", "Команда", "Здесь опубликованные смены коллег по точкам. Вид меняется через «…»."]
      : ["shared", "Кто работает", "В «Общем графике» выбери точку. Э — эспрессо, К — касса, ★ — старший бариста."],
    ["requests", "Отправить заявку", "Нажми на ST вверху, выбери точку, внеси количество и нажми «Проверить заявку»."],
    ["history", "Мои заявки", role === "management" ? "В «Отчётах» хранятся твои отправленные заявки." : "История открывается по значку часов справа вверху."],
    ["mine", "Часы и зарплата", "Нажми на итог под календарём или открой «Мои часы и зарплата» в меню."],
    book, rules, study,
  ];
}

export function QuickMenu({ role, name, job, busy, go, settings, password, logout, active }: Props) {
  const [dialog, show] = useState<"menu" | "guide">();
  const close = () => show(undefined);
  const admin = role === "admin";
  const buyer = role === "buyer";
  const open = (to: Destination) => { close(); go(to); };
  function row(Icon: LucideIcon, label: string, action: () => void, disabled = false) {
    return <button type="button" disabled={disabled} onClick={() => { close(); action(); }}>
      <Icon aria-hidden="true" /><span>{label}</span><ChevronRight aria-hidden="true" />
    </button>;
  }
  return <>
    <button className="icon more-sections" type="button" aria-label="Меню" title="Меню"
      aria-haspopup="dialog" aria-expanded={!!dialog} data-active={active || undefined} onClick={() => show("menu")}>
      <Menu aria-hidden="true"/>
    </button>
    {dialog === "menu" && <Modal title="Меню" small live onClose={close}
      heading={<div className="quick-profile"><h2>{name}</h2>{job && <small>{job}</small>}</div>}>
      <div className="quick-list">
        {buyer && row(ClipboardList, "Товары и поставщики", () => go("settings"))}
        {role === "management" && row(ClipboardList, "Заполнить заявку", () => go("requests"))}
        {admin && row(UsersRound, "Сотрудники", () => go("team"), busy)}
        {!buyer && row(Wallet, admin ? "Зарплаты" : "Мои часы и зарплата", () => go(admin ? "payroll" : "mine"), busy)}
        {!buyer && row(BookOpen, "Библиотека", () => go("book"))}
        {!buyer && role !== "cashier" && row(GraduationCap, "Обучение", () => go("training"))}
        <div className="quick-break" />
        {row(CircleHelp, "Что где", () => show("guide"))}
        {row(Settings, "Настройки приложения", settings)}
        {password && row(KeyRound, "Сменить пароль", password, busy)}
        <button className="quick-exit" type="button" disabled={busy} onClick={() => { close(); logout(); }}>
          <LogOut aria-hidden="true"/>Выйти
        </button>
      </div>
    </Modal>}
    {dialog === "guide" && <Modal title="Что где" small live onClose={close}
      heading={<div className="guide-title"><button type="button" className="icon" aria-label="К меню"
        onClick={() => show("menu")}><ArrowLeft/></button><h2>Что где</h2></div>}>
      <div className="guide-list">
        {tips(role).map(([to, title, text]) => <button type="button" key={title} disabled={to === "calculator" && busy} onClick={() => open(to)}>
          <b>{title}</b><ArrowUpRight aria-hidden="true" /><span>{text}</span>
        </button>)}
      </div>
    </Modal>}
  </>;
}

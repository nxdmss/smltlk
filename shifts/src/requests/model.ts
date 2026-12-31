import { check } from "../lib/events";
import { coffeeShops as shops } from "../lib/shops";

export const groups = {
  bases: "Заготовки",
  bottles: "Фреши в бутылках",
  food: "Выпечка и еда",
  desserts: "Десерты",
  cookies: "Печенье",
  fruit: "Фрукты и ягоды",
};
export const units = ["шт", "г", "л", "мл", "кг"] as const;
export type Unit = typeof units[number];
export type Group = keyof typeof groups;
export type Pool = "workshop" | "shop";
export const categories: Record<Pool, Group[]> = {
  workshop: ["bases", "bottles", "food"],
  shop: ["desserts", "cookies", "fruit"],
};
export const poolOf = (group: Group): Pool => categories.workshop.includes(group) ? "workshop" : "shop";
export const sections = ["order", "stock", "kamila"] as const;
export type Section = typeof sections[number];
export const poolFor = (key: Section) => key === "kamila" ? "shop" : "workshop";
export const names = { order: "В цех", stock: "Инвентаризация", kamila: "Камилле" };
export type Product = { id: string; name: string; group: Group; unit: Unit };
export const orderUnit = "шт";
export const unitFor = (section: Section, product: Product): Unit =>
  section === "order" ? orderUnit : product.unit;
export type Catalog = { version: number; items: Product[] };
export type ChangeProduct = { id: string; item?: Omit<Product,"id"> };
export type Amounts = Record<string,number>;
export type Submission = { token: string; shop: number; needs: string[]; orderUnit: typeof orderUnit } & Record<Section, Amounts>;
export type Line = Product & { amount: number };
export type Contents = { needs: string[]; total: Record<Pool, number> } & Record<Section, Line[]>;
export type Summary = {
  id: number; shop: number; date: string; author: string; seen: boolean;
  counts: Record<Section, number>; needsCount: number;
};
export type Receipt = Summary & { contents: Contents; revision?: number; editor?: string; editedAt?: string; original?: Contents };
export type SupplyState = { version: number; unread: Summary[]; activity?: string };
export type HistoryPage = { entries: Summary[]; more: boolean };
export const decimal = (unit: Unit) => unit === "кг" || unit === "л";
export const increment = (unit: Unit) => decimal(unit) ? .1 : unit === "г" || unit === "мл" ? 100 : 1;
export const formatAmount = (value: number) => String(value).replace(".", ",");
export const unitLabel = (u: Unit) => u === "шт" ? "шт." : u;
export const countRows = (body: Contents, section: Section) =>
  body[section].length + (section === "kamila" ? body.needs.length : 0);

function validText(value: unknown, limit: number) {
  check(typeof value === "string" && value.trim().length && value.length <= limit &&
    !/[\uD800-\uDFFF]/u.test(value), "Проверьте текст.");
  return value.trim().replace(/\s+/gu, " ");
}

export function changeProduct(items: Product[], change: ChangeProduct): Product[] {
  const { id, item } = change;
  const index = items.findIndex(p => p.id === id);
  check(id === "" || index >= 0, "Позиция не найдена.");
  if (!item) {
    check(index >= 0, "Выберите товар.");
    return items.filter(p => p.id !== id);
  }
  const { group, unit } = item;
  check(Object.hasOwn(groups, group) && typeof group === "string" && units.includes(unit), "Проверьте группу и единицу.");
  const name = validText(item.name, 64);
  const normalize = (s: string) => s.toLowerCase().replaceAll("ё", "е");
  const pool = poolOf(group);
  check(!items.some(p => p.id !== id && p.group === group && normalize(p.name) === normalize(name)),
    "Такая позиция уже есть в группе.");
  check(items.filter(p => p.id !== id && poolOf(p.group) === pool).length < 150, "В списке уже 150 позиций.");
  const next = items.slice();
  // Never reinterpret an old draft quantity as a different product or unit.
  const key = index >= 0 && items[index].unit === unit && items[index].name === name &&
    poolOf(items[index].group) === pool ? id : crypto.randomUUID();
  next[index < 0 ? items.length : index] = { id: key, name, group, unit };
  return next;
}

// Both the review screen and the server use the current catalog. No product
// names, units, staff identifiers or timestamps are trusted from the form.
export function makeContents(items: Product[], request: Omit<Submission,"token">): Contents {
  check(Number.isInteger(request.shop) && !!shops[request.shop], "Выберите точку.");
  check(Array.isArray(request.needs) && request.needs.length <= 30, "Можно указать до 30 пожеланий.");
  const needs = request.needs.map(s => validText(s, 120));
  const result: Contents = { order: [], stock: [], kamila: [], needs, total: { workshop: 0, shop: 0 } };
  for (const p of items) result.total[poolOf(p.group)]++;
  for (const key of sections) {
    const values = request[key];
    check(values && typeof values === "object" && !Array.isArray(values), "Проверьте количество.");
    const products = items.filter(p => poolOf(p.group) === poolFor(key) && Object.hasOwn(values, p.id));
    check(products.length === Object.keys(values).length, "Товары изменились. Проверьте заявку.");
    for (const p of products) {
      const amount = values[p.id];
      const unit = unitFor(key, p);
      // Old tabs still submit orders measured in grams or litres.
      if (key === "order" && p.unit !== orderUnit && amount > 0) {
        check(request.orderUnit === orderUnit, "Заказ в цех теперь в штуках. Обновите страницу и укажите количество заново.");
      }
      check(Number.isFinite(amount) && amount >= 0 && amount <= 999999 &&
        (decimal(unit) ? Number(amount.toFixed(3)) === amount : Number.isInteger(amount)),
        "Проверьте количество для «" + p.name + "».");
      if (key !== "order" || amount > 0) result[key].push({ ...p, unit, amount });
    }
  }
  check(sections.some(key => countRows(result, key)), "Укажите количество или добавьте строку в «Нужно».");
  return result;
}

// Keep discontinued products and their original units available when correcting a receipt.
export function receiptItems(items: Product[], previous: Contents): Product[] {
  const byId = new Map(items.map(p => [p.id, p]));
  for (const key of sections) for (const { id, name, group, unit } of previous[key]) {
    if (!byId.has(id) || key === "stock") byId.set(id, { id, name, group, unit });
  }
  return [...byId.values()];
}

import { check } from "../lib/events";
import { coffeeShops as shops } from "../lib/shops";
import { decimal, formatAmount, unitLabel, poolOf, type Product, type Line, type Section, type Amounts } from "./model";

export type Supplier = { id: string; name: string; phone: string; products: string[] };
export type Directory = { version: number; catalog: number; suppliers: Supplier[] };
export type Source = { id: number; author: string; date: string; revision: number };
export type Point = { latest?: Source; needs?: Source & { values: string[] } } &
  Partial<Record<Section, Source & { lines: Line[] }>>;
export type Delivery = { name: string; message: string; at: string; by: string };
export type Daily = {
  day: string; points: Point[]; directory: Directory; targets: Amounts[]; sent: Record<string,Delivery>; token: string;
};
export type Correction = { id: number; revision: number; version: number; needs: string[] } & Record<Section,Amounts>;
export type Order = { supplier?: Supplier; message: string; count: number };

export function phoneNumber(raw: string) {
  check(typeof raw === "string" && raw.length <= 32 && /^\+?[\d\s()-]*$/.test(raw), "Проверьте номер WhatsApp.");
  if (!raw.trim()) return "";
  const digits = raw.replace(/\D/g, "");
  const phone = !raw.startsWith("+") && /^8\d{10}$/.test(digits) ? "7" + digits.slice(1) : digits;
  check(/^[1-9]\d{7,14}$/.test(phone) && (!phone.startsWith("7") || phone.length === 11),
    "Укажите номер с кодом страны, например +7 и ещё 10 цифр.");
  return phone;
}

export function changeSupplier(directory: Directory, items: Product[], entry: Supplier, remove: boolean) {
  const { id, name, phone, products } = entry;
  const others = directory.suppliers.filter(s => s.id !== id);
  check(id === "" ? !remove : others.length < directory.suppliers.length, "Поставщик не найден.");
  if (remove) return others;
  check(others.length < 50, "В списке уже 50 поставщиков.");
  check(typeof name === "string" && name.trim() && name.length <= 64 && !/\p{Cc}/u.test(name), "Укажите название.");
  const number = phoneNumber(phone);
  check(!others.some(s => s.name.toLowerCase() === name.trim().toLowerCase()), "Такое название уже есть.");
  check(!number || !others.some(s => s.phone === number), "Этот номер уже указан у другого поставщика.");
  const available = new Set(items.filter(p => poolOf(p.group) === "shop").map(p => p.id));
  check(Array.isArray(products) && products.length <= 150 && products.every(p => available.has(p)) &&
    new Set(products).size === products.length, "Проверьте список товаров.");
  const saved = { id: id || crypto.randomUUID(), name: name.trim(), phone: number, products };
  // Each product has one supplier. The editor labels any reassignment before saving.
  const next = directory.suppliers.map(s => s.id === id ? saved
    : { ...s, products: s.products.filter(p => !products.includes(p)) });
  if (!id) next.push(saved);
  return next;
}

export const needed = (stock: number, target?: number) =>
  target === undefined ? 0 : Math.max(0, Math.round(target * 1000) - Math.round(stock * 1000)) / 1000;

export function validateTargets(points: Point[], targets: Amounts[]) {
  check(Array.isArray(targets) && targets.length === shops.length, "Проверьте список точек.");
  for (const [shop, values] of targets.entries()) {
    check(values && typeof values === "object" && !Array.isArray(values), "Проверьте количества.");
    const lines = points[shop].kamila?.lines ?? [];
    for (const [id, n] of Object.entries(values)) {
      const row = lines.find(p => p.id === id);
      check(row, "По товару нет остатка. Обновите отчёт.");
      check(Number.isFinite(n) && n >= 0 && n <= 999999 &&
        (decimal(row.unit) ? Number(n.toFixed(3)) === n : Number.isInteger(n)), "Проверьте количество для «" + row.name + "».");
    }
  }
}

function deliveryName(line: Line) {
  if (line.group === "fruit" && ["финики", "манго", "голубика", "клубника"].includes(line.name.toLowerCase()))
    return line.name + " в шоколаде";
  if (line.group === "desserts" && line.name.toLowerCase() === "блинный") return "Блинный торт";
  return line.name;
}

// Build a separate message for each recipient. Never include receipts, authors,
// inventory levels, unassigned products or free-form internal notes in a chat.
export function ordersFor(points: Point[], targets: Amounts[], suppliers: Supplier[]): Order[] {
  const byProduct = new Map(suppliers.flatMap(s => s.products.map(id => [id, s] as const)));
  const orders = new Map<string, Order>();
  points.forEach((point, shop) => {
    const started = new Set<string>();
    for (const line of point.kamila?.lines ?? []) {
      const count = needed(line.amount, targets[shop]?.[line.id]);
      if (!(count > 0)) continue;
      const supplier = byProduct.get(line.id);
      const key = supplier?.id ?? "";
      const order = orders.get(key) ?? { supplier, count: 0, message: "Здравствуйте! Привезите, пожалуйста, в Small Talk" };
      if (!started.has(key)) {
        order.message += "\n\n" + shops[shop].name;
        started.add(key);
      }
      order.message += "\n• " + deliveryName(line) + " × " + formatAmount(count) + " " + unitLabel(line.unit);
      order.count++;
      orders.set(key, order);
    }
  });
  return [...orders.values()];
}

export function chatLink(phone: string, message: string) {
  return phone ? "https://wa.me/" + phoneNumber(phone) + "?text=" + encodeURIComponent(message) : "";
}

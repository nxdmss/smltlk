import { byId, extras, type Extra, type Product } from './data/menu.ts';
import { coffeeShops } from './data/locations.ts';
import type { CartItem, CartSummary, Shopping } from './types';
import { rubles } from './utils.ts';

export const keyFor = (item: CartItem) => JSON.stringify([item.productId, item.size, item.extras]);
export function line(product: Product, size = 0, selected: Extra[] = [], quantity = 1): CartItem {
  return { productId: product.id, size, extras: product.extras.filter(id => selected.includes(id)), quantity };
}
export function lineDetails(item: CartItem) {
  const product = byId.get(item.productId)!;
  const variant = product.sizes[item.size];
  const options = item.extras.map(key => extras[key]);
  const unit = variant.price === null ? null : variant.price + options.reduce((sum, e) => sum + e.price, 0);
  return {
    product,
    details: [variant.label, ...options.map(e => e.label)].filter(Boolean).join(' · '),
    price: unit === null ? null : unit * item.quantity,
  };
}
export function summarize(items: CartItem[]): CartSummary {
  let total: number | null = 0;
  let quantity = 0;
  for (const item of items) {
    quantity += item.quantity;
    const { price } = lineDetails(item);
    total = price === null || total === null ? null : total + price;
  }
  return { quantity, total };
}
export function change(items: CartItem[], target: CartItem, delta: number) {
  const key = keyFor(target);
  const existing = items.find(item => keyFor(item) === key);
  if (!existing) return delta > 0 ? [...items, { ...target, quantity: delta }] : items;
  return items.map(item => item === existing ? { ...item, quantity: item.quantity + delta } : item)
    .filter(item => item.quantity > 0);
}
export function displayPrice(p: Product) {
  const first = p.sizes[0].price;
  if (first === null) return 'Цена в кофейне';
  return (p.sizes.some(s => s.price !== first) ? 'от ' : '') + rubles(first);
}

// Persist only selections. Recalculate prices and reject stale IDs/options on every restore.
export function restored(json: string | null): Shopping {
  const fresh: Shopping = { locationId: coffeeShops[0].id, favorites: [], cart: [] };
  if (!json) return fresh;
  try {
    const saved = JSON.parse(json) as Shopping;
    const locationId = coffeeShops.find(s => s.id === saved.locationId)?.id ?? fresh.locationId;
    const favorites = [...new Set(saved.favorites.filter(id => byId.has(id)))];
    let cart: CartItem[] = [];
    for (const item of saved.cart) {
      const p = byId.get(item?.productId);
      if (!p || !Number.isInteger(item.size) || !p.sizes[item.size] ||
          !Number.isSafeInteger(item.quantity) || item.quantity <= 0 ||
          !Array.isArray(item.extras) || item.extras.some(id => !p.extras.includes(id))) continue;
      cart = change(cart, line(p, item.size, item.extras), item.quantity);
    }
    return { locationId, favorites, cart };
  } catch { return fresh; }
}

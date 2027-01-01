import type { Extra } from './data/menu';

export type Screen = 'menu' | 'locations' | 'cart' | 'checkout' | 'success';
export type CartItem = {
  productId: string;
  size: number;
  extras: Extra[];
  quantity: number;
};
export type CartSummary = { quantity: number; total: number | null };
export type Shopping = { locationId: string; favorites: string[]; cart: CartItem[] };

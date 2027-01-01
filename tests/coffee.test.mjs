import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { menu, byId, categories, extras } from '../src/data/menu.ts';
import { line, lineDetails, change, summarize, restored } from '../src/basket.ts';

test('Every drink has a category, a distinct local photo and at least one valid option', () => {
  const sources = readFileSync('src/data/productImages.ts', 'utf8');
  assert.equal(byId.size, menu.length);
  const photos = new Set();
  for (const p of menu) {
    assert.ok(categories.some(category => category.id === p.category));
    assert.ok(p.sizes.length > 0 && p.sizes.every(s => s.price === null || Number.isInteger(s.price) && s.price > 0));
    const photo = 'assets/menu/' + p.id + '.webp';
    assert.ok(sources.includes(`'${p.id}': require('../../${photo}')`));
    const bytes = readFileSync(photo);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8X');
    assert.ok(bytes[20] & 0x10, p.id + ' should have transparency');
    assert.match(p.id, /^[a-z0-9-]+$/, 'The drink ID must work in #drink/ links');
    photos.add(bytes.toString('base64'));
  }
  assert.equal(photos.size, menu.length);
});

test('Sizes, options and prices from the public menu', () => {
  const prices = id => byId.get(id).sizes.map(s => s.price);
  assert.deepEqual(prices('cappuccino'), [210,250]);
  assert.deepEqual(prices('filter-coffee'), [190,220]);
  assert.deepEqual(prices('cocoa'), [200,250]);
  assert.deepEqual(prices('teas'), [150,150,150,150,150]);
  assert.deepEqual(Object.values(extras).map(e => e.price), [90,60,30,50,80,80]);
  assert.equal(byId.get('teas').category, 'other');
  assert.equal(byId.get('iced-latte').category, 'cold');
  assert.deepEqual(new Set(menu.map(p => p.category)), new Set(categories.filter(c => c.id !== 'all').map(c => c.id)));
});

test('Combine identical drinks only, calculate extras once per cup and restore with current prices', () => {
  const p = byId.get('cappuccino');
  const latte = line(p, 1, ['syrup','alt','syrup']);
  let cart = change([], latte, 1);
  cart = change(cart, line(p, 1, ['alt','syrup']), 1);
  assert.equal(cart.length, 1);
  assert.equal(lineDetails(cart[0]).price, 740);
  cart = change(cart, line(p), 1);
  assert.equal(cart.length, 2);
  assert.deepEqual(summarize(cart), {quantity: 3, total: 950});
  const saved = restored(JSON.stringify({ locationId: 'gagarina', favorites:['latte','old'], cart:[
    ...cart, {productId: 'bad'}, { ...latte, size: -1 }, { ...latte, extras: ['cola'] },
  ]}));
  assert.deepEqual(saved, {locationId: 'gagarina', favorites:['latte'], cart});
  assert.deepEqual(summarize(change(saved.cart, latte, -2)), {quantity: 1, total: 210});
  assert.deepEqual(restored('bad').cart, []);
});

test('An unknown price prevents a misleading order total', () => {
  const unpriced = { ...byId.get('cappuccino'), id:'season-test', sizes:[{ label:'', price:null }] };
  byId.set(unpriced.id, unpriced);
  try {
    assert.deepEqual(summarize([line(byId.get('latte')), line(unpriced, 0, ['syrup'])]), {quantity: 2, total: null});
  } finally { byId.delete(unpriced.id); }
});

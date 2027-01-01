import assert from 'node:assert/strict';
import { byId } from '../src/data/menu.ts';

const result = await fetch('https://smalltalkadmin.ru/menu.json', {
  signal: AbortSignal.timeout(12000),
});
if (!result.ok) throw new Error('Список напитков недоступен. HTTP ' + result.status);
const drinks = await result.json();
assert.ok(Array.isArray(drinks) && drinks.length > 0, 'Нет опубликованного меню');
for (const drink of drinks) {
  assert.deepEqual(Object.keys(drink).sort(), ['group', 'id', 'name', 'sizes']);
  assert.ok(byId.has(drink.id), 'Добавьте в витрину напиток ' + drink.name);
}
const other = [...byId.values()].filter(p => !drinks.some(drink => drink.id === p.id));
console.log('Напитков из техкарт в меню — ' + drinks.length);
console.log('Дополнительные позиции — ' + other.map(p => p.name).join(', '));

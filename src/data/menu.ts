export const categories = [
  { id: 'all', label: 'Все' },
  { id: 'classic', label: 'Классика' },
  { id: 'cold', label: 'Холодные' },
  { id: 'sweet', label: 'Сладкое' },
  { id: 'shake', label: 'Коктейли' },
  { id: 'other', label: 'Не кофе' },
  { id: 'season', label: 'Сезонное' },
] as const;
export type MenuCategory = typeof categories[number]['id'];
export type ProductCategory = Exclude<MenuCategory, 'all'>;
export type ProductSize = { label: string; price: number | null };
export const extras = {
  alt: { label: 'Альтернативное молоко', price: 90 },
  cola: { label: 'Кола, 100 мл', price: 60 },
  syrup: { label: 'Сироп', price: 30 },
  milk: { label: 'Молоко', price: 50 },
  foam: { label: 'Сливочная пенка', price: 80 },
  protein: { label: 'Протеин', price: 80 },
};
export type Extra = keyof typeof extras;
export type Product = {
  id: string;
  name: string;
  description: string;
  category: ProductCategory;
  sizes: ProductSize[];
  extras: Extra[];
};
const coffee: Extra[] = ['milk', 'syrup', 'foam'];
const milky: Extra[] = ['alt', 'syrup', 'foam'];
const cold: Extra[] = ['cola', 'syrup'];
const shake: Extra[] = ['protein', 'syrup', 'foam'];
const sizes = (small: number, large: number) => [
  { label: 'Обычный', price: small }, { label: 'Большой', price: large },
];
function drink(id: string, category: ProductCategory, name: string, description: string,
  price: number | null | ProductSize[], extras: Extra[] = [], label = ''): Product {
  return { id, category, name, description, sizes: Array.isArray(price) ? price : [{ label, price }], extras };
}

// Stable IDs correspond to the guest-safe drink list at /menu.json.
// Public prices come from the café menu of 10 June 2026. A missing price is never zero.
export const menu: Product[] = [
  drink('cappuccino', 'classic', 'Капучино', 'Эспрессо и молоко с плотной шапкой нежной пены.', sizes(210, 250), milky),
  drink('strawberry', 'season', 'Матча-клубника', 'Зелёная матча, прохладное молоко и яркая клубника со льдом.', 370, milky, '400 мл'),
  drink('iced-latte', 'cold', 'Айс-латте', 'Мягкий молочный кофе с эспрессо и кубиками льда.', 300, milky, '400 мл'),
  drink('bumble', 'cold', 'Бамбл', 'Эспрессо, апельсиновый сок и лёд. Перемешайте, чтобы соединить два слоя.', 350, [], '400 мл'),
  drink('latte', 'classic', 'Латте', 'Много тёплого молока, немного пены и эспрессо.', 250, milky, '350 мл'),
  drink('flat-white', 'classic', 'Флэт уайт', 'Двойной эспрессо и тонкий слой молочной пены. Насыщеннее латте.', 230, milky, '250 мл'),
  drink('classic-raf', 'sweet', 'Раф классика', 'Сливочный кофе с мягким ванильным послевкусием.', 290, ['syrup'], '350 мл'),
  drink('matcha-latte', 'other', 'Матча-латте', 'Зелёный чай матча и взбитое тёплое молоко.', 270, milky, '350 мл'),
  drink('espresso', 'classic', 'Эспрессо', 'Короткий, плотный кофе с золотистой пенкой.', 200, coffee),
  drink('filter-coffee', 'classic', 'Фильтр', 'Чёрный кофе, заваренный капельным способом. Зерно дня подскажет бариста.', sizes(190, 220), coffee),
  drink('americano', 'classic', 'Американо', 'Эспрессо с горячей водой для более лёгкого вкуса.', 200, coffee),
  drink('lungo', 'classic', 'Лунго-тоник', 'Длинный кофейный шот и тоник с лёгкой горчинкой.', 270, cold),
  drink('ginger-tonic', 'classic', 'Джинджер-тоник', 'Пряный имбирный вкус и прохладный газированный тоник.', 270, ['syrup']),
  drink('v60', 'classic', 'Воронка V60', 'Кофе ручного заваривания. Воронка подчёркивает тонкие ноты зерна.', 300, coffee, '300 мл'),
  drink('iced-matcha', 'cold', 'Айс-матча', 'Матча на холодном молоке со льдом.', 300, milky),
  drink('cream-iced', 'cold', 'Сливочный айс-латте', 'Кофе со льдом и воздушной сливочной пенкой.', 320, ['syrup']),
  drink('espresso-cola', 'cold', 'Эспрессо с колой', 'Сладкая газированная кола и терпкий эспрессо.', 270, ['cola']),
  drink('espresso-tonic', 'cold', 'Эспрессо-тоник', 'Контраст кофейной горчинки и искристого тоника со льдом.', 300, cold, '400 мл'),
  drink('brew-cola', 'cold', 'Колд-брю с колой', 'Кофе холодного заваривания с колой и льдом.', 300, ['cola']),
  drink('brew-pomegranate', 'cold', 'Колд-брю с гранатом', 'Кофе холодного заваривания с терпким гранатовым вкусом.', 300, cold),
  drink('brew-currant', 'cold', 'Колд-брю со смородиной', 'Холодный кофе с яркой ягодной кислинкой смородины.', 300, cold),
  drink('matcha-fresh', 'cold', 'Матча-апельсин', 'Матча на апельсиновом фреше со льдом.', 370, [], '400 мл'),
  drink('popcorn', 'cold', 'Чёрная матча с попкорном', 'Матча со вкусом попкорна и взрывной карамелью.', 300),
  drink('iced-cocoa', 'cold', 'Холодное какао', 'Молочное какао с кубиками льда.', null, milky),
  drink('fresh', 'cold', 'Фреш', 'Свежевыжатый сок. Уточните выбор фруктов в кофейне.', null),
  drink('redbull', 'cold', 'Редбулл-тоник', 'Холодный тоник с энергетическим напитком.', null),
  drink('urbech', 'sweet', 'Раф урбеч', 'Густой сливочный раф с насыщенным вкусом урбеча.', 320),
  drink('syrup-raf', 'sweet', 'Раф с сиропом', 'Сливочный кофе с сиропом. Вкус можно выбрать у бариста.', [{ label: '200 мл', price: null }, { label: '300 мл', price: null }]),
  drink('raspberry-raf', 'sweet', 'Раф «Малина»', 'Нежный раф с ягодным акцентом малины.', null),
  drink('vanilla-shake', 'shake', 'Сливочный коктейль', 'Классический густой молочный коктейль со сливочным вкусом.', 280, shake),
  drink('chocolate-shake', 'shake', 'Шоколадный коктейль', 'Молочный коктейль с насыщенным вкусом шоколада.', 280, shake),
  drink('banana', 'shake', 'Банановый коктейль', 'Банан и молочная основа, взбитые в густую пену.', 310, shake),
  drink('choco-banana', 'shake', 'Шоколадно-банановый коктейль', 'Сладкий банан и шоколад в одном молочном коктейле.', 310, shake),
  drink('berries', 'shake', 'Ягодный коктейль', 'Яркий ягодный вкус на мягкой молочной основе.', 310, shake),
  drink('protein', 'shake', 'Протеиновый коктейль', 'Плотный молочный коктейль с протеином.', 320, ['syrup']),
  drink('cocoa', 'other', 'Какао', 'Горячее какао на молоке с бархатистой пеной.', sizes(200, 250), milky),
  drink('teas', 'other', 'Классический чай', 'Выберите сорт чая. Бариста заварит его перед подачей.',
    ['Чёрный', 'Масала', 'Жасмин', 'Молочный улун', 'Изумрудный'].map(label => ({ label, price: 150 })), ['milk']),
  drink('mango-tea', 'other', 'Чай манго-маракуйя', 'Согревающий чай с мягким манго и кислинкой маракуйи.', 270),
  drink('raspberry-ginger', 'other', 'Чай малина-имбирь', 'Ягодный чай с пряным имбирным послевкусием.', 270),
  drink('vitamin', 'other', 'Витаминный чай', 'Горячий фруктовый чай с бодрящей кислинкой.', 270),
  drink('mulled', 'other', 'Виноградный глинтвейн', 'Тёплый виноградный напиток с ароматом пряностей.', null),
  drink('peach', 'season', 'Лимонад персик-маракуйя', 'Сочный персик и тропическая кислинка маракуйи.', 280, [], '400 мл'),
  drink('kiwi', 'season', 'Лимонад киви-маракуйя', 'Яркий кисло-сладкий лимонад с киви и маракуйей.', 280),
  drink('barberry', 'season', 'Лимонад барбарис-гранат', 'Прохладный лимонад с терпким гранатом и вкусом барбариса.', 280, [], '400 мл'),
  drink('cold-cocoa', 'season', 'Колд-брю с какао', 'Кофе холодного заваривания с шоколадными нотами какао.', 350),
  drink('bueno', 'season', 'Раф «Буэно»', 'Сливочный раф с десертным шоколадно-ореховым вкусом.', null),
  drink('mousse', 'season', 'Американо «Шоколадный мусс»', 'Чёрный кофе под воздушным шоколадным муссом.', null),
  drink('toffee', 'season', 'Латте «Ириска»', 'Молочный кофе со вкусом сливочной карамели.', null, ['alt']),
  drink('filter', 'season', 'Фильтр-тоник', 'Фильтр-кофе в паре с игристым тоником.', null),
  drink('feijoa', 'season', 'Фейхоа, мандарин и груша', 'Фруктовое сочетание спелой груши, мандарина и фейхоа.', null),
  drink('whisky', 'season', 'Виски-кола', 'Напиток со вкусом виски и колы. Состав уточните у бариста.', null),
  drink('sorrel', 'season', 'Щавелевый лимонад', 'Свежий травяной аромат и лёгкая кислинка щавеля.', null),
];

export const byId = new Map(menu.map(p => [p.id, p]));
export function normalized(value: string) {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z0-9]+/g, ' ').trim();
}
export function matches(product: Product, term: string) {
  const searchable = normalized([product.name, product.description, ...product.sizes.map(s => s.label)].join(' '));
  return normalized(term).split(' ').every(word => searchable.includes(word));
}

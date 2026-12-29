import type { Card, Dose } from "./catalog";
import { matchingVariants, measures, plural } from "./measures";

export type SheetEntry = {
  title: string;
  variant: number;
  rows: { name: string; value: string; measured: boolean }[];
  temperature?: string;
};

// Keep the two seasonal menus in stable reading order, pairing recipes
// of similar lengths. Any later additions follow the existing cells.
const layout: Partial<Record<Card["group"], string[]>> = {
  new: [
    "mousse", "bueno", "toffee", "feijoa",
    "whisky", "filter", "peach", "kiwi",
    "barberry", "popcorn", "strawberry", "sorrel", "cold-cocoa",
  ],
  cold: [
    "cream-iced", "iced-latte", "iced-cocoa", "bumble",
    "fresh", "matcha-fresh", "brew-currant", "brew-pomegranate",
    "brew-cola", "espresso-cola", "redbull", "espresso-tonic", "iced-matcha",
  ],
};
export function arrange(cards: Card[], group: Card["group"]) {
  const order = layout[group];
  if (!order) return cards;
  const rank = new Map(order.map((id,i) => [id,i]));
  return [...cards].sort((a,b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length));
}

function rows(items: Dose[]) {
  const { values } = measures(items);
  return items.map((item, index) => ({
    name: item.name.replace(/ · ([12])×$/, " ×$1"), value: values[index], measured: item.amount !== null,
  }));
}

// In the printed menu, fruit and tea options share a dose. Only group them
// when all other ingredients are identical and one row changes in name alone.
function alternatives(card: Card): Dose[] | undefined {
  const [first, ...rest] = card.variants;
  if (!rest.length || rest.some(v => v.items.length !== first.items.length || v.temp !== first.temp)) return;
  const changes = first.items.flatMap((item, index) =>
    rest.some(v => JSON.stringify(v.items[index]) !== JSON.stringify(item)) ? [index] : []);
  if (changes.length !== 1) return;
  const index = changes[0];
  const options = card.variants.map(v => v.items[index]);
  if (options.some(d => d.ref || d.amount === null ||
    d.amount !== options[0].amount || d.unit !== options[0].unit || d.high !== options[0].high)) return;
  const names = options.map((d,i) => i ? d.name.toLocaleLowerCase("ru") : d.name);
  const name = names.slice(0,-1).join(", ") + " или " + names.at(-1);
  return first.items.map((item,i) => i === index ? {...item, name} : item);
}

export function sheetEntries(card: Card, query: string): SheetEntry[] {
  const indexes = matchingVariants(card, query);
  const selected = indexes[0];
  if (card.id === "espresso" && indexes.length > 1 && card.variants.every(v => v.items.length === 1)) {
    return [{title: card.name, variant: selected, rows: rows(card.variants.map(v => v.items[0]))}];
  }
  const combined = indexes.length === card.variants.length && alternatives(card);
  if (combined) {
    return [{title: card.name, variant: selected, rows: rows(combined), temperature: card.variants[0].temp}];
  }
  return indexes.map(variant => {
    const serving = card.variants[variant];
    const size = serving.label.toLocaleLowerCase("ru").replace(/(\d) (мл|г)$/, "$1 $2");
    const label = card.variants.length > 1 ? " " + size : "";
    const name = card.name.replace(/ с /g, " с ").replace(/ и /g, " и ");
    const batch = card.batch && card.batch > 1
      ? " на " + card.batch + " " + plural(card.batch, ["порцию", "порции", "порций"]) : "";
    return {
      title: name + label + batch, variant, temperature: serving.temp,
      rows: rows(serving.items),
    };
  });
}

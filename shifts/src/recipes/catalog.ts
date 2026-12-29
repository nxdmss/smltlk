// Quantities describe ingredients before preparation. Unit totals are never converted to an output weight.
export const groups = {
  new: "Новинки",
  classic: "Классика",
  cold: "Холодные напитки",
  sweet: "Сладкие напитки",
  shake: "Коктейли",
  tea: "Авторские чаи",
  prep: "Заготовки",
} as const;
export type Group = keyof typeof groups;
export type Unit = "г"|"мл"|"шт."|"ч. л."|"долька"|"ломтик"|"кубик"|"";
export type Dose = {
  name: string; amount: number | null; unit: Unit; high?: number;
  ref?: string; text?: string;
};
export type Serving = {label: string; items: Dose[]; temp?: string};
export type Card = {
  id:string; name:string; group:Group; source:1|2;
  variants:Serving[];
  steps:string[]; tip:string; note?:string; aliases?:string;
  // Extra instructions are labelled as advice.
  advised?: boolean;
  batch?:number;
};
export type RecipeBook = { cards: Card[]; reference: Partial<Record<Group,string>> };

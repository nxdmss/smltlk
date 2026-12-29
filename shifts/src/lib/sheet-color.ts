import type { Person } from "./schedule";

// The roster keeps its original order, including archived people. Sorting a
// view, editing a name or adding a new person must not reassign existing colors.
const palette = [
  "#9EDCEC", "#FFB58B", "#BBE4A1", "#D1BCF6", "#F8C7D9", "#F9DE81",
  "#8DDBC4", "#B6CAFA", "#E6C6A7", "#F69B94", "#C9DF7B", "#DCA1D8",
  "#80BDDF", "#FFD3B8", "#86C7A0", "#AAA3E9", "#EB8FAE", "#EFB45E",
  "#B4EFE7", "#8EA8DC", "#D0D9E1", "#FFDDDE", "#E6F3B1", "#F1D2F2",
];

export function validSheetColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function autoSheetColor(index: number) {
  return palette[index] ?? toHex({ h: (index * 137.508) % 360, s: 56, l: 70 + (index % 3) * 6 });
}

export function sheetColors(people: Person[]) {
  return new Map(people.map((p, index) => [p.id, p.sheetColor || autoSheetColor(index)]));
}

function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

// Select whichever text color has the higher contrast on the exact chosen fill.
export function sheetStyle(hex: string) {
  const [r, g, b] = rgb(hex).map((v) =>
    v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4,
  );
  const light = .2126 * r + .7152 * g + .0722 * b;
  return { backgroundColor: hex, color: light > .179 ? "#000000" : "#FFFFFF" };
}

export type Hsl = { h: number; s: number; l: number };

export function fromHex(hex: string): Hsl {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min, l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l: 100 * l };
  const hue = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((hue + 6) % 6) * 60, s: 100 * d / (1 - Math.abs(2 * l - 1)), l: 100 * l };
}

export function toHex({ h, s, l }: Hsl) {
  const a = (s / 100) * Math.min(l, 100 - l);
  const channel = (offset: number) => {
    const k = (offset + h / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255 / 100).toString(16).padStart(2, "0");
  };
  return ("#" + channel(0) + channel(8) + channel(4)).toUpperCase();
}

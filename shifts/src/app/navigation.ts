import { endStamp, type Person, type Shift } from "../lib/schedule";
import type { Area } from "../recipes/library";

export type Role = "admin" | "buyer" | "management" | "cashier" | "barista";
export type Section = "schedule" | "team" | "payroll" | "requests" | "history" | "settings" | "book";
export type Shortcut = { to: "mine" | "calculator" | "shared" };
export type Destination = Section | Area | Shortcut["to"] | "today";

export function navigationRole(admin: boolean, buyer: boolean, self?: Person): Role {
  if (admin) return "admin";
  if (buyer) return "buyer";
  if (self?.badge === "management") return "management";
  return self?.skill === "cashier" ? "cashier" : "barista";
}

export const primaryTabs: Record<Role, [Section | "training", string][]> = {
  admin: [["schedule", "График"], ["team", "Команда"], ["requests", "Заявки"]],
  buyer: [["requests", "Отчёты"], ["history", "История"], ["schedule", "График"]],
  management: [["schedule", "График"], ["team", "Команда"], ["history", "Отчёты"]],
  cashier: [["schedule", "График"], ["requests", "Заявки"], ["training", "Обучение"]],
  barista: [["schedule", "График"], ["book", "Библиотека"], ["requests", "Заявки"]],
};

export function bookArea(value?: string | null): Area | undefined {
  if (value === "techcards" || value === "food" || value === "training" || value === "knowledge" || value === "regulations") return value;
}

// A badge changes shortcuts only. The buyer and staff retain their own scopes.
export function sectionFor(role: Role, hash: string): Section {
  if (role === "buyer") {
    if (hash === "history" || hash === "settings" || hash === "schedule") return hash;
    return "requests";
  }
  if (bookArea(hash)) return "book";
  if (hash === "team" && (role === "admin" || role === "management")) return "team";
  if (hash === "payroll" && role === "admin") return "payroll";
  if (hash === "history" && role !== "admin") return "history";
  return hash === "requests" ? "requests" : "schedule";
}

export function mainTab(role: Role, section: Section, area?: Area): Section | "training" {
  if (section === "payroll") return "team";
  if (section === "history" && (role === "barista" || role === "cashier")) return "requests";
  if (section === "book" && role === "cashier" && (area === "training" || area === "knowledge" || area === "regulations")) return "training";
  return section;
}

// Use a published shift for this account, never another person's private preference.
export function suggestedPoint(shifts: readonly Shift[], now: string) {
  let nearest: Shift | undefined;
  let latest: Shift | undefined;
  for (const shift of shifts) {
    if (shift.absent) continue;
    if (endStamp(shift) > now) {
      if (!nearest || shift.day + shift.start < nearest.day + nearest.start) nearest = shift;
    } else if (!latest || shift.day + shift.start > latest.day + latest.start) latest = shift;
  }
  return (nearest ?? latest)?.shop;
}

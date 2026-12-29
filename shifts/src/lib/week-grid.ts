import { type Data, type Shift, days, shops } from "./schedule";
import { duties, partsOf } from "./full-shifts";
import { hoursFor, periodSlots } from "./weekly";

// Each location keeps its own hours and full-day assignments, even on a shared row.
export function weekGrid(view: Data, week: string, rows: Shift[], shop: number) {
  const locations = shop < 0 ? shops.map((_, i) => i) : [shop];
  const columns = locations.map((place) => {
    const shifts = rows.filter((s) => s.shop === place);
    const full = duties(shifts, view).filter((s) => s.full);
    const fullIds = new Set(full.flatMap(partsOf).map((s) => s.id));
    const hours = hoursFor(view, week, place);
    return (day: string) => ({
      shop: place,
      periods: [0, 1].map((k) => periodSlots(shifts, place, day, k, hours, fullIds)),
      full: full.filter((s) => s.day === day),
    });
  });
  const dates = days(week).map((day) => ({ day, cells: columns.map((column) => column(day)) }));
  return { locations, dates };
}

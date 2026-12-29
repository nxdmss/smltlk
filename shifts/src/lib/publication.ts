import { type Data, days, monday, planned, shops, startOfMonth } from "./schedule";
import { editedDates } from "./month-grid";
import { hoursFor, periodSlots } from "./weekly";

export function publicationVacancies(data: Data, focus: string, monthly: boolean) {
  // A monthly release includes only edited weeks and only their dates in this month.
  const month = startOfMonth(focus);
  const weeks = monthly
    ? [...new Set([...editedDates(data, focus)].map(monday))].sort()
    : [monday(focus)];
  const vacancies = [];
  for (const week of weeks) {
    const rows = planned(data, week);
    for (const day of days(week)) {
      if (monthly && startOfMonth(day) !== month) continue;
      for (let shop = 0; shop < shops.length; shop++) {
        const pair = hoursFor(data, week, shop);
        for (const period of [0, 1]) {
          for (const slot of periodSlots(rows, shop, day, period, pair).empty) {
            vacancies.push({ slot, period });
          }
        }
      }
    }
  }
  return vacancies;
}

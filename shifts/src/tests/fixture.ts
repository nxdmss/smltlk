import { testTeam } from "./people";
import { monday, add, type Data, type Shift, presetHours, byDate } from "../lib/schedule";
const uid = () => crypto.randomUUID();

// The demo covers the same two positions per shift as the spreadsheet.
// Attendance is only recorded after the manager confirms a completed shift.
export function seed(now: string): Data {
  const people = testTeam().filter((p) => !p.archived);
  const live: Shift[] = [],
    published: string[] = [];
  const first = monday(now.slice(0, 10));
  for (let week = -6; week <= 2; week++) {
    const start = add(first, week * 7);
    published.push(start);
    for (let i = 0; i < 7; i++) {
      const offset = week * 7 + i,
        day = add(start, i);
      for (let k = 0; k < 16; k++) {
        if (offset > 0 && k >= 8 && (k + offset) % 13 === 0) continue;
        const shop = Math.floor((k % 8) / 2);
        // Rotate the list without assigning anyone twice on the same day.
        const index = (((offset * 7 + k) % people.length) + people.length) % people.length;
        live.push({
          id: uid(),
          who: people[index].id,
          day,
          shop,
          mark: k < 8 ? "Э" : "К",
          ...presetHours(shop)[k % 2],
          note: "",
        });
      }
    }
  }
  return {
    layout: 4,
    people,
    live: live.sort(byDate),
    published,
    drafts: {},
    notices: people.map((p) => ({
      id: uid(),
      who: p.id,
      title: "Пример графика",
      text: "Расстановка по дням тестовая. Часы подтверждает администратор.",
      date: now,
      seen: false,
    })),
  };
}

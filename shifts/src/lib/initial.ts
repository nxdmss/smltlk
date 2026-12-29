import type { Data } from "./schedule";

// Only used by manual setup on an empty volume. Existing installations always use SQLite.
export function seed(_now: string): Data {
  return {
    layout: 4,
    people: [{ id: "p0", name: "Сотрудник", job: "Без статуса", code: "", email: "" }],
    live: [], published: [], drafts: {}, notices: [],
  };
}

import { add, monday, range, shortDay, num } from "@/lib/schedule";
import type { DateProps } from "./board";
import { Arrows } from "./ui";

// A legacy rate change inside the week splits the calculation at a month boundary.
export function rateDates({ from, last }: { from: string; last: string }) {
  return from === last ? shortDay(from) : num(from) + "–" + shortDay(last);
}

export function PayWeekBar({ focus, setFocus, today }: DateProps & { today: string }) {
  const week = monday(focus),
    current = monday(today);
  const title = range(week, true);
  const end = add(week, 6);
  const years =
    week.slice(0, 4) === end.slice(0, 4) ? week.slice(0, 4) : week.slice(0, 4) + "–" + end.slice(0, 4);
  return (
    <div className="month-bar pay-week">
      <h2 aria-live="polite" title={title + " · " + years}>
        {title}
      </h2>
      <Arrows
        unit="неделя"
        onChange={(step) => {
          const next = add(focus, step * 7);
          setFocus(monday(next) === current ? today : next);
        }}
      />
      {week !== current && (
        <button type="button" className="return" onClick={() => setFocus(today)}>
          Сегодня
        </button>
      )}
    </div>
  );
}

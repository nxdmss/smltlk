"use client";
import { ChevronRight, TriangleAlert } from "lucide-react";
import { type Shift, locationName, shortDay, station } from "@/lib/schedule";
import type { publicationVacancies } from "@/lib/publication";

type Props = {
  vacancies: ReturnType<typeof publicationVacancies>;
  choose: (slot: Shift) => void;
  busy: boolean;
};

export function PublishReminder({ vacancies, choose, busy }: Props) {
  return (
    <section className="publish-reminder" aria-label="Проверка графика">
      <h3 className="cell-caption" role="alert">
        <TriangleAlert aria-hidden="true" size={19} />
        {vacancies.length === 1 ? "Есть пустая ячейка" : "Пустые ячейки · " + vacancies.length}
      </h3>
      <div className="reminder-body">
        {vacancies.map(({ slot, period }) => (
          <button
            type="button"
            key={[slot.day, slot.shop, period, slot.mark].join("/")}
            disabled={busy}
            onClick={() => choose(slot)}
          >
            <span>{shortDay(slot.day)} · {locationName(slot.shop)}</span>
            <b>{period ? "Вечер" : "Утро"} · {station(slot.mark)}</b>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  );
}

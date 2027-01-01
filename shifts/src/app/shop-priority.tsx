import { useState } from "react";
import { shops, type PlanPreference } from "@/lib/schedule";
import type { Mutate } from "./page";
import { Modal } from "./ui";

export type Priority = NonNullable<PlanPreference["priority"]>;
export const priorityNames = {
  only: "Только здесь",
  primary: "Основная",
  prefer: "Желательно",
};

export function ShopPriority({ shop, priority, onChange }: {
  shop: number; priority: Priority; onChange: (choice: Priority) => void;
}) {
  const place = shops[shop].name;
  return (
    <div className="location-rules">
      <div className="location-choices" role="group" aria-label="Приоритет точки">
        {(["only", "primary", "prefer"] as const).map(key => (
          <button type="button" key={key} aria-pressed={priority === key}
            onClick={() => onChange(key)}>{priorityNames[key]}</button>
        ))}
      </div>
      <p aria-live="polite">
        {priority === "only" ? `Авторасчёт ставит смены только на ${place}. Вручную можно выбрать другую точку.`
          : priority === "primary" ? `Сначала ${place}. При нехватке людей возможны подмены на других точках.`
          : `Можно работать на любой точке. При равных условиях расчёт выберет ${place}.`}
      </p>
    </div>
  );
}

export type EditPriority = { who: string; shop: number; current: Priority; choice: Priority };

export function PriorityDialog({ edit, name, mutate, busy, close }: {
  edit: EditPriority; name: string; mutate: Mutate; busy: boolean; close: () => void;
}) {
  const { shop, who, current } = edit;
  const [priority, choose] = useState(edit.choice);
  const [error, setError] = useState("");
  async function save() {
    setError("");
    try {
      if (await mutate({ type: "planPriority", who, shop, priority }, "Приоритет сохранён")) close();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal title={name + " · " + shops[shop].name} onClose={() => { if (!busy) close(); }} small>
      <fieldset className="planner-settings priority-edit" disabled={busy}>
        <ShopPriority shop={shop} priority={priority} onChange={choose} />
        <p>Правило сохранится для следующих месяцев. Текущий расчёт обновится сразу.</p>
        {error && <p role="alert">{error}</p>}
        <button type="button" className="primary full" disabled={current === priority} onClick={save}>
          {busy ? "Сохраняем…" : "Сохранить в карточке"}
        </button>
      </fieldset>
    </Modal>
  );
}

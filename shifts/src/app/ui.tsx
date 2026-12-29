"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X, ChevronLeft, ChevronRight, Sun, Moon, SunMoon } from "lucide-react";
import {
  type Duty,
  partsOf,
  roleChange,
  fullyConfirmed,
  correctedDuty,
  confirmedMinutes,
} from "@/lib/full-shifts";
import {
  station,
  type Hours,
  type Person,
  initials,
  hoursLabel,
  minutes,
  duration,
  isMorning,
  shops,
  prettyDay,
  endStamp,
  workedMinutes,
} from "@/lib/schedule";

export function Brand() {
  return (
    <span className="brand">
      <svg width="43" height="31" aria-hidden="true" viewBox="0 0 100 72" fill="none">
        <path d="M0 0H44V17.5C44 47.5 29.5 67 0 72V52.6C15.4 51.7 24.4 41.8 25.3 24H0V0Z" fill="#FA4713" />
        <path
          d="M53 0H97V17.5C97 47.5 82.5 67 53 72V52.6C68.4 51.7 77.4 41.8 78.3 24H53V0Z"
          fill="#FA4713"
        />
      </svg>
    </span>
  );
}
export function StaffName({ name, status }: { name: string; status?: string }) {
  return (
    <span className="staff-name">
      <b>{name}</b>
      {status && <span className="staff-status">{status}</span>}
    </span>
  );
}

export function Portrait({ p }: { p: Person }) {
  return <span className="avatar">{initials(p.name)}</span>;
}
export function Phase({ s, pair }: { s: Duty; pair?: Hours[] }) {
  return (
    <span className={"phase " + (s.full ? "all-day" : isMorning(s, pair) ? "sun" : "moon")}>
      {s.full ? <SunMoon /> : isMorning(s, pair) ? <Sun /> : <Moon />}
    </span>
  );
}
export function Arrows({ onChange, unit }: { onChange: (step: number) => void; unit: string }) {
  return (
    <span className="arrows">
      <button
        type="button"
        className="icon"
        aria-label={unit === "неделя" ? "Предыдущая неделя" : "Предыдущий месяц"}
        onClick={() => onChange(-1)}
      >
        <ChevronLeft />
      </button>
      <button
        type="button"
        className="icon"
        aria-label={unit === "неделя" ? "Следующая неделя" : "Следующий месяц"}
        onClick={() => onChange(1)}
      >
        <ChevronRight />
      </button>
    </span>
  );
}
export function Modal({
  title,
  heading,
  children,
  onClose,
  small = false,
  live = false,
}: {
  title: string;
  heading?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  small?: boolean;
  live?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={small ? "narrow" : ""}
      aria-label={title}
      data-live={live || undefined}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet">
        <div className="modal-top spread">
          {heading === undefined ? <h2>{title}</h2> : heading}
          <button className="icon" type="button" onClick={onClose} aria-label="Закрыть">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="detail-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
export function ShiftInfo({ item, now, pair }: { item: Duty; now: string; pair?: Hours[] }) {
  const location = shops[item.shop],
    change = roleChange(item),
    corrected = correctedDuty(item),
    worked = confirmedMinutes(item, now);
  return (
    <>
      <div className="detail-head">
        <Phase s={item} pair={pair} />
        <div>
          <span>{prettyDay(item.day, now.slice(0, 10))}</span>
          <h2>{hoursLabel(item)}</h2>
        </div>
      </div>
      <Row label="Кофейня">{location.name}</Row>
      {change ? (
        <>
          <Row label={item.start + "–" + change.start}>{station(item.mark)}</Row>
          <Row label={change.start + "–" + item.end}>{station(change.mark)}</Row>
        </>
      ) : (
        item.mark && <Row label="Позиция">{station(item.mark)}</Row>
      )}
      {(!fullyConfirmed(item, now) || corrected) && <Row label="По графику">{duration(minutes(item))}</Row>}
      {corrected
        ? partsOf(item).map(
            (part, i) =>
              endStamp(part) <= now && (
                <Row key={part.id} label={item.parts ? (i ? "Вечер" : "Утро") : "Факт"}>
                  {part.absent
                    ? "Невыход · 0 ч"
                    : hoursLabel(part.actual ?? part) + " · " + duration(workedMinutes(part, now))}
                </Row>
              ),
          )
        : worked > 0 && <Row label="Отработано">{duration(worked)}</Row>}
      {item.note && <p className="soft">{item.note}</p>}
    </>
  );
}
export function Message({ error }: { error: string }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;
}
export function downloadCalendar(shifts: Duty[]) {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, "\\$&");
  const stamp = (n: number) =>
    new Date(n).toISOString().replaceAll("-", "").replaceAll(":", "").split(".")[0] + "Z";
  const fold = (s: string) => {
    const enc = new TextEncoder();
    let len = 0,
      line = "";
    for (const ch of s) {
      const n = enc.encode(ch).byteLength;
      if (len + n > 73) {
        line += "\r\n ";
        len = 1;
      }
      line += ch;
      len += n;
    }
    return line;
  };
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Small Talk//Team//RU",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Small Talk",
  ];
  for (const s of shifts) {
    const time = Date.parse(s.day + "T" + s.start + ":00+03:00");
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + s.id + "@smalltalk.shifts",
      "DTSTAMP:" + stamp(Date.now()),
      "DTSTART:" + stamp(time),
      "DTEND:" + stamp(time + 60000 * minutes(s)),
      "SUMMARY:" + esc("Смена · " + shops[s.shop].name),
      "DESCRIPTION:" +
        esc(
          [...(s.parts || []).map((part) => hoursLabel(part) + " · " + station(part.mark)), s.note]
            .filter(Boolean)
            .join("\n"),
        ),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  const url = URL.createObjectURL(
    new Blob([lines.map(fold).join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" }),
  );
  const tag = document.createElement("a");
  tag.href = url;
  tag.download = "SmallTalk-" + shifts[0].day + ".ics";
  document.body.appendChild(tag);
  tag.click();
  tag.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

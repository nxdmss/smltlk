"use client";
import { useEffect, useState } from "react";
import { ArrowLeftRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  type View,
  type PublicShift,
  type SwapChoice,
  type Exchange,
  shortDay,
  locationName,
  weekNames,
  dow,
} from "@/lib/schedule";
import { roleLabel } from "@/lib/full-shifts";
import { Message, Modal } from "./ui";
import { swapChoices } from "./api";
import type { Mutate } from "./page";

type Actions = { mutate: Mutate; busy: boolean };
function Brief({ s }: { s: PublicShift }) {
  const role = roleLabel(s);
  return (
    <span className="swap-brief">
      <strong>
        {weekNames[dow(s.day)]}, {shortDay(s.day)}
      </strong>
      <span>
        {s.start}–{s.end}
      </span>
      <span>
        {locationName(s.shop)}
        {role && " · " + role}
      </span>
    </span>
  );
}

export function Offer({
  view,
  give,
  busy,
  mutate,
  close,
  back,
}: Actions & {
  view: View;
  give: string;
  close: () => void;
  back: () => void;
}) {
  const [choices, setChoices] = useState<SwapChoice[] | null>(null);
  const [person, select] = useState("");
  const [selected, choose] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setChoices(null);
    select("");
    choose("");
    swapChoices(give, view.version)
      .then((rows) => {
        if (current) setChoices(rows);
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [give, view.version]);
  const names = [...new Set(choices?.map((s) => s.name))].sort((a, b) => a.localeCompare(b, "ru"));
  const mine = view.live.find((s) => s.id === give);
  const own = view.board.find(
    (s) => s.mine && s.day === mine?.day && s.shop === mine.shop && s.start === mine.start,
  );
  const target = choices?.find((s) => s.id === selected);
  const title = target ? "Обмен · " + target.name : person || "С кем поменяться?";
  async function send() {
    try {
      if (await mutate({ type: "offer", give, take: selected }, "Предложение отправлено")) close();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal
      title={title}
      onClose={close}
      key={title}
      heading={
        <div className="swap-title">
          <button
            className="icon"
            aria-label="Назад"
            type="button"
            disabled={busy}
            onClick={() => {
              setError("");
              if (target) choose("");
              else if (person) select("");
              else back();
            }}
          >
            <ChevronLeft />
          </button>
          <h2>{title}</h2>
        </div>
      }
    >
      <Message error={error} />
      {!choices && !error && (
        <p className="muted" role="status">
          Ищем подходящие смены…
        </p>
      )}
      {choices && !choices.length && (
        <p className="muted">У коллег с доступом нет подходящих смен для обмена.</p>
      )}
      {own && target ? (
        <>
          <SwapDetails mine={own} other={target} />
          <button type="button" className="primary full" disabled={busy} onClick={() => void send()}>
            Отправить предложение
          </button>
        </>
      ) : person ? (
        <div className="swap-options">
          {own && (
            <>
              <small>Ваша смена</small>
              <Brief s={own} />
            </>
          )}
          <small>Что взять взамен</small>
          {choices
            ?.filter((s) => s.name === person)
            .map((s) => (
              <button key={s.id} type="button" onClick={() => choose(s.id)}>
                <Brief s={s} />
                <ChevronRight />
              </button>
            ))}
        </div>
      ) : choices && choices.length > 0 ? (
        <div className="name-grid swap-names">
          {names.map((name) => (
            <button key={name} type="button" onClick={() => select(name)}>
              {name}
            </button>
          ))}
        </div>
      ) : null}
    </Modal>
  );
}

function SwapDetails({ mine, other }: { mine: PublicShift; other: PublicShift }) {
  return (
    <div className="swap-details">
      <small>Отдаёте</small>
      <Brief s={mine} />
      <small>Получаете</small>
      <Brief s={other} />
    </div>
  );
}

export function ExchangeCard({ exchange, busy, mutate }: Actions & { exchange: Exchange }) {
  const [error, setError] = useState("");
  const { id, mine, other, incoming } = exchange;
  async function answer(action: "accept" | "decline" | "cancel") {
    setError("");
    try {
      await mutate({ type: "answer", id, action });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="swap-card">
      <h3>
        <ArrowLeftRight />
        {incoming ? "Предложение · " : "Ждём ответа · "}
        {other.name}
      </h3>
      <SwapDetails mine={mine} other={other} />
      <Message error={error} />
      <div className="swap-actions">
        {incoming ? (
          <>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => void answer("decline")}
            >
              Отклонить
            </button>
            <button type="button" className="primary" disabled={busy} onClick={() => void answer("accept")}>
              Поменяться
            </button>
          </>
        ) : (
          <button type="button" className="secondary" disabled={busy} onClick={() => void answer("cancel")}>
            Отозвать предложение
          </button>
        )}
      </div>
    </section>
  );
}

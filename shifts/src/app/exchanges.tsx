"use client";
import { useEffect, useState } from "react";
import { ArrowLeftRight, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  type View,
  type PublicShift,
  type SwapChoice,
  type Exchange,
  type Transfer,
  shortDay,
  locationName,
  weekNames,
  dow,
} from "@/lib/schedule";
import { roleLabel } from "@/lib/full-shifts";
import { Message, Modal } from "./ui";
import { swapChoices, transferChoices } from "./api";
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
  mode,
  busy,
  mutate,
  close,
  back,
}: Actions & {
  view: View;
  give: string;
  mode: "swap" | "transfer";
  close: () => void;
  back: () => void;
}) {
  const transfer = mode === "transfer";
  const [options, setOptions] = useState<{ names: string[]; shifts: SwapChoice[] } | null>(null);
  const [person, select] = useState("");
  const [selected, choose] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setOptions(null);
    select("");
    choose("");
    async function load() {
      if (transfer) return { names: await transferChoices(give, view.version), shifts: [] };
      const shifts = await swapChoices(give, view.version);
      const names = [...new Set(shifts.map((s) => s.name))].sort((a, b) => a.localeCompare(b, "ru"));
      return { names, shifts };
    }
    load()
      .then((result) => {
        if (current) setOptions(result);
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [give, view.version, transfer]);
  const choices = options?.shifts;
  const names = options?.names;
  const mine = view.live.find((s) => s.id === give);
  const own = view.board.find(
    (s) => s.mine && s.day === mine?.day && s.shop === mine.shop && s.start === mine.start,
  );
  const target = choices?.find((s) => s.id === selected);
  const title = transfer
    ? person
      ? "Передача · " + person
      : "Кому отдать смену?"
    : target
      ? "Обмен · " + target.name
      : person || "С кем поменяться?";
  async function send() {
    try {
      const change = transfer
        ? { type: "transfer" as const, give, recipient: person }
        : { type: "offer" as const, give, take: selected };
      if (await mutate(change, "Предложение отправлено")) close();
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
          {transfer ? "Ищем коллег с выходным…" : "Ищем подходящие смены…"}
        </p>
      )}
      {names && !names.length && (
        <p className="muted">
          {transfer
            ? "В этот день нет свободных коллег с кодом входа."
            : "У коллег с доступом нет подходящих смен для обмена."}
        </p>
      )}
      {own && (target || (transfer && person)) ? (
        <>
          {target ? (
            <SwapDetails mine={own} other={target} />
          ) : (
            <div className="swap-details">
              <small>Отдаёте без обмена</small>
              <Brief s={own} />
              <p className="note">Смена перейдёт коллеге после согласия.</p>
            </div>
          )}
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
      ) : names && names.length > 0 ? (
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

export function ExchangeCard({ exchange, busy, mutate }: Actions & { exchange: Exchange | Transfer }) {
  const [error, setError] = useState("");
  const { id, incoming } = exchange;
  const transfer = "slot" in exchange;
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
        {transfer ? <ArrowRight /> : <ArrowLeftRight />}
        {incoming ? (transfer ? "Смена от коллеги · " : "Предложение · ") : "Ждём ответа · "}
        {transfer ? exchange.colleague : exchange.other.name}
      </h3>
      {transfer ? (
        <div className="swap-details">
          <small>{incoming ? "Взять смену без обмена" : "Отдаёте без обмена"}</small>
          <Brief s={exchange.slot} />
        </div>
      ) : (
        <SwapDetails mine={exchange.mine} other={exchange.other} />
      )}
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
              {transfer ? "Взять смену" : "Поменяться"}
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

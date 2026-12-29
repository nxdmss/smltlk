"use client";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { Pipette, RotateCcw } from "lucide-react";
import { fromHex, sheetStyle, toHex, validSheetColor, type Hsl } from "@/lib/sheet-color";
import { StaffName } from "./ui";

type Props = {
  automatic: string;
  value?: string;
  name: string;
  status: string;
  onChange: (hex: string) => void;
};

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));

export function SheetColor({ automatic, value, name, status, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const color = value || automatic;
  const [tone, setTone] = useState(() => fromHex(color));
  const [typed, setTyped] = useState<string>();
  const { h, s, l } = tone;
  const preview = sheetStyle(color);
  const hues = [0, 60, 120, 180, 240, 300, 360].map((deg) => "hsl(" + deg + ", " + s + "%, 50%)");

  function choose(next: Hsl) {
    setTone(next);
    setTyped(undefined);
    onChange(toHex(next));
  }
  function point(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    choose({
      h: 360 * clamp((e.clientX - rect.left) / rect.width, 1),
      l: 100 * clamp((rect.bottom - e.clientY) / rect.height, 1),
      s,
    });
  }
  function move(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowLeft") choose({ ...tone, h: clamp(h - step, 360) });
    else if (e.key === "ArrowRight") choose({ ...tone, h: clamp(h + step, 360) });
    else if (e.key === "ArrowUp") choose({ ...tone, l: clamp(l + step, 100) });
    else if (e.key === "ArrowDown") choose({ ...tone, l: clamp(l - step, 100) });
    else return;
    e.preventDefault();
  }

  return (
    <>
      <div className="field">
        Цвет в таблице
        <button
          type="button" className="sheet-swatch" aria-label="Цвет в таблице"
          title={color} aria-expanded={open} style={preview}
          onClick={() => { setOpen(!open); setTyped(undefined); }}
        >
          <Pipette aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div className="color-editor" role="group" aria-label="Выбор цвета">
          <div className="color-controls">
            <div
              className="color-square" role="slider" tabIndex={0}
              aria-label="Оттенок по горизонтали, светлота по вертикали"
              aria-valuenow={Math.round(h)} aria-valuemax={360}
              aria-valuetext={Math.round(h) + "°, светлота " + Math.round(l) + "%"}
              style={{ backgroundImage: "linear-gradient(white, #fff0 50%, #0000 50%, black), linear-gradient(to right, " + hues.join(",") + ")" }}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                point(e);
              }}
              onPointerMove={(e) => {
                if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId)) point(e);
              }}
              onKeyDown={move}
            >
              <span style={{ left: h / 3.6 + "%", top: 100 - l + "%", backgroundColor: color }} />
            </div>
            <input
              className="color-saturation" type="range" min={0} max={100} value={Math.round(s)}
              aria-label="Насыщенность" title="Насыщенность"
              style={{ backgroundImage: "linear-gradient(to right, #888, hsl(" + h + ",100%,50%))" }}
              onChange={(e) => choose({ ...tone, s: e.currentTarget.valueAsNumber })}
            />
          </div>
          <div className="color-options">
            <div className="color-example" style={preview}>
              <StaffName name={name.trim() || "Имя"} status={status} />
            </div>
            <label>
              HEX
              <input
                type="text" required autoComplete="off" spellCheck={false} aria-label="Цвет HEX"
                maxLength={7} pattern="#?[0-9A-Fa-f]{6}" title="Шесть знаков, например #FA4713"
                value={typed ?? color}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const text = e.target.value.toUpperCase();
                  setTyped(text);
                  const hex = text.startsWith("#") ? text : "#" + text;
                  if (validSheetColor(hex)) {
                    setTone(fromHex(hex));
                    onChange(hex);
                  }
                }}
              />
            </label>
            <button type="button" className="color-reset" disabled={!value && typed === undefined} onClick={() => {
              setTone(fromHex(automatic));
              setTyped(undefined);
              onChange("");
            }}>
              <RotateCcw aria-hidden="true" /> Авто
            </button>
          </div>
        </div>
      )}
    </>
  );
}

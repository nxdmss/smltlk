import { useLayoutEffect, useState, type ReactNode } from "react";
import { Modal } from "./ui";

const key = "st-theme-v1";
const choices = [
  ["light", "Белая"],
  ["dark", "Чёрная"],
  ["system", "Системная"],
] as const;
type Theme = typeof choices[number][0];

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(key);
    if (saved === "dark" || saved === "system") return saved;
  } catch {}
  return "light";
}

export function useTheme() {
  const [theme, setTheme] = useState(readTheme);
  useLayoutEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      const dark = theme === "dark" || (theme === "system" && system.matches);
      const root = document.documentElement;
      root.dataset.theme = dark ? "dark" : "light";
      const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (bar) bar.content = getComputedStyle(root).getPropertyValue("--surface").trim();
    }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setTheme(readTheme());
    }
    apply();
    if (theme === "system") system.addEventListener("change", apply);
    window.addEventListener("storage", sync);
    return () => {
      system.removeEventListener("change", apply);
      window.removeEventListener("storage", sync);
    };
  }, [theme]);

  function choose(next: Theme) {
    setTheme(next);
    try { localStorage.setItem(key, next); } catch {}
  }
  return { theme, choose };
}

export function ThemeDialog({ theme, choose, onClose, children }: ReturnType<typeof useTheme> & {
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Modal title="Настройки" small live onClose={onClose}>
      <div className="theme-setting" role="group" aria-label="Тема">
        <b>Тема</b>
        <div className="segments">
          {choices.map(([value, name]) => (
            <button type="button" key={value} aria-pressed={theme === value}
              className={theme === value ? "active" : ""} onClick={() => choose(value)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      {children}
    </Modal>
  );
}

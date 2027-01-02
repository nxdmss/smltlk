import { useEffect, useState } from "react";

type InstallPrompt = Event & { prompt(): Promise<unknown> };

let worker: Promise<ServiceWorkerRegistration> | undefined;
export function appWorkers() {
  try { return navigator.serviceWorker; } catch { return undefined; }
}
export async function registerAppWorker() {
  return worker ??= navigator.serviceWorker.register("/push-worker.js", {
    scope: "/", updateViaCache: "none",
  }).catch(error => {
    worker = undefined;
    throw error;
  });
}

export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    !!(navigator as Navigator & { standalone?: boolean }).standalone;
}

export function appleMobile() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function AppleInstall() {
  const [expanded, setExpanded] = useState(false);
  return <section className="pwa-install" aria-label="Установка Small Talk">
    <button type="button" className="primary" aria-expanded={expanded}
      aria-controls="pwa-apple-steps" onClick={() => setExpanded(open => !open)}>
      Установить Small Talk
    </button>
    <p id="pwa-apple-steps" hidden={!expanded}>
      В Safari нажмите «Поделиться» → «На экран “Домой”». Если есть переключатель
      «Открывать как веб-приложение», включите его. Нажмите «Добавить» и откройте Small Talk с новой иконки.
    </p>
  </section>;
}

function OpenInChrome() {
  const [status, setStatus] = useState("");
  const url = new URL("/", location.origin);
  const chrome = `intent://${url.host}/#Intent;scheme=${url.protocol.slice(0, -1)};package=com.android.chrome;end`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url.href);
      setStatus("Адрес скопирован. Вставьте его в Chrome.");
    } catch {
      setStatus(`Введите в Chrome: ${url.host}`);
    }
  }
  return <section className="pwa-install" aria-label="Установка Small Talk">
    <b>Установка на Android</b>
    <p>Если внизу виден адрес сайта, Small Talk открыт в браузере. Установите приложение через Chrome и запустите его с новой иконки.</p>
    <a className="primary" href={chrome}>Открыть в Chrome</a>
    <button type="button" className="secondary" onClick={() => void copy()}>Скопировать адрес</button>
    {status && <p role="status">{status}</p>}
  </section>;
}

export function usePwaInstall() {
  const android = /Android/i.test(navigator.userAgent);
  const yandex = android && /\b(?:YaBrowser|YaSearchBrowser|YandexBrowser|YandexSearch)\//i.test(navigator.userAgent);
  const canPrompt = android && !yandex;
  const [added, setAdded] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt>();
  useEffect(() => {
    function offer(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function done() {
      setAdded(true);
      setPrompt(undefined);
    }
    if (canPrompt) {
      window.addEventListener("beforeinstallprompt", offer);
      window.addEventListener("appinstalled", done);
    }
    let lastCheck = 0;
    function connect() {
      if (!window.isSecureContext || !appWorkers()) return;
      lastCheck = Date.now();
      // Some installed browsers reuse an active registration for hours.
      // Check in the background without reloading over an open form.
      void registerAppWorker().then(registration => {
        if (registration.active && !registration.installing && !registration.waiting)
          return registration.update();
      }).catch(() => {});
    }
    function foreground() {
      if (!document.hidden && Date.now() - lastCheck > 3600000) connect();
    }
    connect();
    window.addEventListener("online", connect);
    document.addEventListener("visibilitychange", foreground);
    return () => {
      window.removeEventListener("online", connect);
      document.removeEventListener("visibilitychange", foreground);
      if (canPrompt) {
        window.removeEventListener("beforeinstallprompt", offer);
        window.removeEventListener("appinstalled", done);
      }
    };
  }, [canPrompt]);

  if (isStandalone()) return null;
  if (appleMobile()) return <AppleInstall />;
  if (!android) return null;
  if (yandex) return <OpenInChrome />;
  async function install() {
    if (!prompt) return;
    setPrompt(undefined);
    try { await prompt.prompt(); } catch { /* The browser menu remains available. */ }
  }
  return <section className="pwa-install" aria-label="Установка Small Talk">
    <b>Приложение на Android</b>
    {added ? <p role="status">Откройте Small Talk с новой иконки на главном экране.</p>
    : prompt ? <button type="button" className="primary" onClick={() => void install()}>
      Установить Small Talk
    </button> : <p>В Chrome нажмите ⋮ → «Установить приложение». Если сначала появится «Добавить на главный экран», выберите «Установить».</p>}
  </section>;
}

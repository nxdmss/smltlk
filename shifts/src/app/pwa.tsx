import { useEffect, useState } from "react";

type InstallPrompt = Event & { prompt(): Promise<unknown> };

let worker: Promise<ServiceWorkerRegistration> | undefined;
export function registerAppWorker() {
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

export function usePwaInstall() {
  const android = /Android/i.test(navigator.userAgent);
  const [installed, setInstalled] = useState(isStandalone);
  const [prompt, setPrompt] = useState<InstallPrompt>();
  useEffect(() => {
    function offer(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function done() {
      setInstalled(true);
      setPrompt(undefined);
    }
    if (android) {
      window.addEventListener("beforeinstallprompt", offer);
      window.addEventListener("appinstalled", done);
    }
    if (window.isSecureContext && "serviceWorker" in navigator)
      void registerAppWorker().catch(() => {});
    return () => {
      if (android) {
        window.removeEventListener("beforeinstallprompt", offer);
        window.removeEventListener("appinstalled", done);
      }
    };
  }, [android]);

  if (!android || installed) return null;
  async function install() {
    if (!prompt) return;
    setPrompt(undefined);
    try { await prompt.prompt(); } catch { /* The browser menu remains available. */ }
  }
  return <section className="pwa-install" aria-label="Установка Small Talk">
    <b>Приложение на Android</b>
    {prompt ? <button type="button" className="primary" onClick={() => void install()}>
      Установить Small Talk
    </button> : <p>Откройте меню Chrome ⋮ и выберите «Установить приложение».</p>}
  </section>;
}

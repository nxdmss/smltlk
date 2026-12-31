import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { pushApi } from "./api";

type Device = {
  registration: ServiceWorkerRegistration;
  subscription: PushSubscription | null;
  publicKey: string;
  online: boolean;
  enabled: boolean;
};
const preference = "st-schedule-push-v1";
function saved() {
  try { return localStorage.getItem(preference); } catch { return null; }
}
function remember(value: string) {
  try { localStorage.setItem(preference, value); } catch {}
}
function supported() {
  return window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
function installed() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    !!(navigator as Navigator & { standalone?: boolean }).standalone;
}
function appleMobile() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function decode(key: string) {
  return Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}
function sameKey(subscription: PushSubscription, key: string) {
  const current = subscription.options.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  const target = decode(key);
  return bytes.length === target.length && target.every((n, i) => bytes[i] === n);
}
function errorText(error: unknown) {
  if (Notification.permission === "denied") return "";
  return error instanceof Error && "status" in error ? error.message :
    "Не удалось подключить уведомления. Проверьте интернет и повторите.";
}
export async function releasePush() {
  remember("");
  if (!supported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  } catch { /* The server also revokes this device with its session. */ }
}

export function useSchedulePush(account: string, open: boolean) {
  const [device, setDevice] = useState<Device>();
  const [pending, setPending] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(false);
  const [retry, setRetry] = useState(0);
  const current = useRef(0);
  const busy = useRef(false);
  const available = !!account && supported();
  useEffect(() => {
    setDevice(undefined);
    setInfo("");
    setError("");
    setHidden(false);
    setPending(false);
    busy.current = false;
    return () => { current.current++; };
  }, [account]);
  useEffect(() => {
    if (!available) return;
    async function sync() {
      if (busy.current || document.hidden) return;
      const id = ++current.current;
      try {
        const registration = await navigator.serviceWorker.register("/push-worker.js", { scope: "/", updateViaCache: "none" });
        if (!registration.active) await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        const state = await pushApi.status(account, subscription?.endpoint);
        if (id !== current.current) return;
        const matches = subscription && sameKey(subscription, state.publicKey) && Notification.permission === "granted";
        if (!matches) state.enabled = false;
        // Reattach the same opted-in browser after a new session, never another profile.
        if (subscription && matches && !state.enabled && saved() === account) {
          Object.assign(state, await pushApi.enable(account, state.publicKey, subscription));
        }
        if (id === current.current) {
          setDevice({ registration, subscription, ...state });
          setError("");
        }
      } catch (e) {
        if (id === current.current) setError(errorText(e));
      }
    }
    void sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    return () => {
      if (!busy.current) current.current++;
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
    };
  }, [account, available, open, retry]);

  async function act(action: "enable" | "disable" | "test") {
    if (!device || busy.current) return;
    busy.current = true;
    const id = ++current.current;
    setPending(true);
    setError("");
    setInfo("");
    try {
      if (action === "enable") {
        // iOS requires the permission prompt to follow the tap directly.
        if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") {
          setHidden(true);
          if (Notification.permission !== "denied") setInfo("Разрешите уведомления в окне браузера.");
          return;
        }
        if (id !== current.current) return;
        let sub = await device.registration.pushManager.getSubscription();
        if (sub && !sameKey(sub, device.publicKey)) {
          await sub.unsubscribe();
          sub = null;
        }
        sub ??= await device.registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: decode(device.publicKey),
        });
        if (id !== current.current) return;
        const state = await pushApi.enable(account, device.publicKey, sub);
        if (id !== current.current) return;
        remember(account);
        setDevice({ ...device, ...state, subscription: sub });
      } else if (action === "disable") {
        const state = await pushApi.disable(account);
        if (id !== current.current) return;
        remember("off:" + account);
        setDevice({ ...device, ...state, subscription: null });
        await device.subscription?.unsubscribe().catch(() => {});
      } else if (device.subscription) {
        await pushApi.test(account, device.subscription.endpoint);
        if (id === current.current) setInfo("Проверка отправлена только на это устройство.");
      }
    } catch (e) {
      if (id !== current.current) return;
      if (action === "test" && (e as { status?: number }).status === 409) {
        remember("");
        await device.subscription?.unsubscribe().catch(() => {});
        setDevice({ ...device, enabled: false, subscription: null });
      }
      setError(errorText(e));
    } finally {
      if (id === current.current) {
        setPending(false);
        busy.current = false;
      }
    }
  }

  const denied = available && Notification.permission === "denied";
  const hint = !available ? (appleMobile() && !installed()
    ? "В Safari нажмите «Поделиться» → «На экран Домой». Откройте Small Talk с иконки и нажмите на колокольчик."
    : "На этом устройстве браузер не поддерживает пуши. Обновите его или откройте приложение с экрана «Домой».")
    : denied ? "Уведомления заблокированы. Разрешите их для Small Talk в настройках устройства или браузера."
      : !device ? (error ? "" : "Проверяем устройство…")
        : !device.online ? "Сервер пока не отправляет пуши. Подписку можно сохранить заранее."
          : device.enabled ? "Включены на этом устройстве." : "Получайте пуш, когда администратор публикует график.";
  const enable = <button type="button" className="primary" disabled={pending} onClick={() => void act("enable")}>
    {pending ? "Подключаем…" : "Включить"}
  </button>;
  const settings = <section className="schedule-push" aria-label="Изменения графика">
    <strong>Изменения графика</strong>
    {hint && <p>{hint}</p>}
    {available && !denied && device && <div className="push-actions">
      {device.enabled ? <>
        <button type="button" className="secondary" disabled={pending} onClick={() => void act("disable")}>Выключить</button>
        <button type="button" className="primary" disabled={pending || !device.online} onClick={() => void act("test")}>Проверить</button>
      </> : enable}
    </div>}
    {error && <p role="alert">{error}</p>}
    {available && (!device?.online && (device || error)) &&
      <button type="button" className="push-retry" onClick={() => setRetry(n => n + 1)}>Обновить статус</button>}
    {info && <p role="status">{info}</p>}
  </section>;
  const invite = available && installed() && device?.online && !device.enabled && !denied &&
    !hidden && !open && saved() !== "off:" + account && (
      <div className="push-invite">
        <strong>Уведомлять об изменениях графика?</strong>
        {enable}
        <button type="button" className="icon" aria-label="Скрыть предложение" onClick={() => {
          remember("off:" + account); setHidden(true);
        }}><X size={18}/></button>
        {error && <p role="alert">{error}</p>}
      </div>
    );
  return { settings, invite };
}

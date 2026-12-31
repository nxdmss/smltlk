import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { pushApi } from "./api";
import { Brand } from "./ui";

type Device = {
  registration: ServiceWorkerRegistration;
  subscription: PushSubscription | null;
  publicKey: string;
  online: boolean;
  enabled: boolean;
};
const preference = "st-device-push-v2:";
function saved(account: string) {
  try {
    const choice = localStorage.getItem(preference + account);
    if (choice) return choice;
    const legacy = localStorage.getItem("st-schedule-push-v1");
    return legacy === account ? "on" : legacy === "off:" + account ? "off" : null;
  } catch { return null; }
}
function remember(account: string, value: "on" | "off" | "shown") {
  try { localStorage.setItem(preference + account, value); } catch {}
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
async function subscribe(registration: ServiceWorkerRegistration, key: string) {
  let sub = await registration.pushManager.getSubscription();
  if (sub && (sub.expirationTime && sub.expirationTime <= Date.now() || !sameKey(sub, key))) {
    await sub.unsubscribe();
    sub = null;
  }
  return sub ?? registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decode(key) });
}

export async function releasePush(offline: boolean) {
  if (!supported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    // Online logout already unlinks the server. Keep the installation's
    // browser permission and endpoint so returning doesn't require another tap.
    if (offline) await (await registration?.pushManager.getSubscription())?.unsubscribe();
    for (const note of await registration?.getNotifications() ?? []) note.close();
  } catch { /* Older browsers may not support enumerating notifications. */ }
}

function PushWelcome({ account, dismiss, children }: {
  account: string; dismiss: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    remember(account, "shown");
    return () => el.close();
  }, [account]);
  const rows = account === "buyer" ? [
    ["Заявки", "Новые заявки с четырёх точек"],
    ["Правки", "Исправления в заявках от администратора"],
    ["График", "Изменения в общем графике"],
  ] : account === "manager" ? [
    ["График", "Публикация изменений на всех точках"],
    ["Смены", "Обмены и передачи смен между сотрудниками"],
    ["Заявки", "Новые заявки и исправления от Камиллы"],
  ] : [
    ["График", "Новые, изменённые и отменённые смены"],
    ["Обмены", "Предложения смен и ответы коллег"],
    ["Часы", "Изменения отработанного времени"],
  ];
  return <dialog ref={ref} className="push-welcome" aria-labelledby="push-welcome-title"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="push-welcome-inner">
      <div className="push-welcome-head">
        <Brand />
        <button type="button" className="icon" aria-label="Закрыть" onClick={dismiss}><X /></button>
      </div>
      <div className="push-welcome-main">
        <div>
          <h1 id="push-welcome-title">Включите уведомления</h1>
          <p>Small Talk сообщит об изменениях, даже когда приложение закрыто.</p>
        </div>
        <div>
          <table aria-label="Какие уведомления будут приходить"><tbody>
            {rows.map(([name, text]) => <tr key={name}><th scope="row">{name}</th><td>{text}</td></tr>)}
          </tbody></table>
          {children}
        </div>
      </div>
    </div>
  </dialog>;
}

export function useDevicePush(account: string, open: boolean) {
  const [device, setDevice] = useState<Device>();
  const [pending, setPending] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [welcome, setWelcome] = useState(false);
  const [retry, setRetry] = useState(0);
  const current = useRef(0);
  const busy = useRef(false);
  const available = !!account && supported();
  useEffect(() => {
    setDevice(undefined);
    setInfo("");
    setError("");
    setWelcome(false);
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
        let subscription = await registration.pushManager.getSubscription();
        const state = await pushApi.status(account, subscription?.endpoint);
        if (id !== current.current) return;
        const granted = Notification.permission === "granted";
        const optedIn = state.enabled || saved(account) === "on";
        if (!granted || !subscription || !sameKey(subscription, state.publicKey) ||
            (subscription.expirationTime && subscription.expirationTime <= Date.now())) state.enabled = false;
        // Never ask the OS in the background. Renew only an existing opt-in for
        // this profile, including when the browser rotated or lost the endpoint.
        if (granted && optedIn && !state.enabled) {
          try {
            subscription = await subscribe(registration, state.publicKey);
            if (id !== current.current) return;
            Object.assign(state, await pushApi.enable(account, state.publicKey, subscription));
          } catch (e) {
            if (id === current.current) {
              setDevice({ registration, subscription, ...state });
              setError(e instanceof Error && "status" in e ? e.message : "Нажмите «Включить», чтобы восстановить подписку.");
            }
            return;
          }
        }
        if (id === current.current) {
          if (state.enabled) remember(account, "on");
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
          setWelcome(false);
          if (Notification.permission !== "denied") setInfo("Разрешите уведомления в окне браузера.");
          return;
        }
        if (id !== current.current) return;
        const sub = await subscribe(device.registration, device.publicKey);
        if (id !== current.current) return;
        const state = await pushApi.enable(account, device.publicKey, sub);
        if (id !== current.current) return;
        remember(account, "on");
        setWelcome(false);
        setDevice({ ...device, ...state, subscription: sub });
      } else if (action === "disable") {
        const state = await pushApi.disable(account);
        if (id !== current.current) return;
        remember(account, "off");
        setDevice({ ...device, ...state, subscription: null });
        await device.subscription?.unsubscribe().catch(() => {});
      } else if (device.subscription) {
        await pushApi.test(account, device.subscription.endpoint);
        if (id === current.current) setInfo("Проверка отправлена только на это устройство.");
      }
    } catch (e) {
      if (id !== current.current) return;
      if (action === "test" && (e as { status?: number }).status === 409) {
        await device.subscription?.unsubscribe().catch(() => {});
        setDevice({ ...device, enabled: false, subscription: null });
        setRetry(n => n + 1);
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
  useEffect(() => {
    if (available && device?.online && !device.enabled && !denied && !open && !saved(account)) setWelcome(true);
  }, [available, account, device, denied, open]);
  const hint = !available ? (appleMobile() && !installed()
    ? "В Safari нажмите «Поделиться» → «На экран Домой». Откройте Small Talk с иконки и нажмите на колокольчик."
    : "На этом устройстве браузер не поддерживает пуши. Обновите его или откройте приложение с экрана «Домой».")
    : denied ? "Уведомления заблокированы. Разрешите их для Small Talk в настройках устройства или браузера."
      : !device ? (error ? "" : "Проверяем устройство…")
        : !device.online ? "Сервер пока не отправляет пуши. Подписку можно сохранить заранее."
          : device.enabled ? "Все уведомления включены на этом устройстве." : "Получайте все уведомления, даже когда Small Talk закрыт.";
  const enable = <button type="button" className="primary" disabled={pending} onClick={() => void act("enable")}>
    {pending ? "Подключаем…" : "Включить"}
  </button>;
  const settings = <section className="schedule-push" aria-label="Пуш-уведомления">
    <strong>Пуш-уведомления</strong>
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
  const invite = welcome && available && !open && device && !device.enabled && !denied && (
      <PushWelcome account={account} dismiss={() => setWelcome(false)}>
        {enable}
        {error && <p role="alert">{error}</p>}
      </PushWelcome>
    );
  return { settings, invite };
}

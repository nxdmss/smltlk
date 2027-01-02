import type { Amounts, Catalog, ChangeProduct, HistoryPage, Receipt, Submission } from "../requests/model";
import type { Correction, Daily, Directory, Supplier } from "../requests/purchasing";
import type { Academy, Assessment, FoodBook, FoodEdit, Progress, RegulationBook, TrainingSubmission } from "../recipes/academy";
import type { RecipeBook } from "../recipes/catalog";
import type { Change, View, SwapChoice, StaffLabel } from "@/lib/schedule";
if (typeof location !== "undefined" && location.hash && !["#techcards", "#food", "#training", "#knowledge", "#regulations", "#requests", "#team", "#payroll", "#schedule", "#history", "#settings", "#notifications"].includes(location.hash))
  history.replaceState(null, "", location.pathname + location.search);
async function post<T>(action: string, body: object, signal?: AbortSignal, batch = false): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let payload: string | Blob = JSON.stringify(body);
  if (batch) {
    // Keep the entire replacement in one versioned transaction under the
    // 64 KB reverse proxy limit, including when names contain Cyrillic text.
    const raw = new Blob([payload]);
    if (raw.size > 1024 * 1024) throw new Error("Слишком много смен. Выберите меньше месяцев.");
    if (raw.size > 32768) {
      if (typeof CompressionStream === "undefined")
        throw new Error("Для загрузки большого графика обновите браузер.");
      payload = await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob();
      if (payload.size > 64000) throw new Error("Слишком большой график. Выберите меньше месяцев.");
      headers["Content-Encoding"] = "gzip";
    }
  }
  const response = await fetch("/api/" + action, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    signal,
    keepalive: action === "logout",
    headers,
    body: payload,
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Сервис временно недоступен.");
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error || "Ошибка сервера."), {
      status: response.status,
    });
  return data as T;
}
async function postWithTimeout<T>(action: string, body: object) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    return await post<T>(action, body, controller.signal);
  } catch (error) {
    if (controller.signal.aborted)
      throw Object.assign(new Error("Сервер Small Talk долго не отвечает. Повторите попытку."), { status: 408 });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
// The session itself is an HttpOnly cookie. This marker only synchronizes
// tabs and prevents an offline logout from restoring the old profile.
export const accountEvent = "st-shifts-account-v2";
function notify(state: string) {
  try {
    localStorage.setItem(accountEvent, state + ":" + Date.now());
  } catch {}
}
export async function signOut() {
  notify("out");
  await post("logout", {});
}
export async function signIn(pin: string, password?: string) {
  const { view } = await postWithTimeout<{ view: View }>("login", { pin, password });
  notify("in");
  return view;
}
export async function resume(signal?: AbortSignal) {
  try {
    if (localStorage.getItem(accountEvent)?.startsWith("out:")) return null;
  } catch {}
  try {
    return await (signal ? post<View | null>("resume", {}, signal) : postWithTimeout<View | null>("resume", {}));
  } catch (error) {
    if ([401, 403].includes((error as { status: number }).status)) return null;
    throw error;
  }
}
// A rejection of one request (including a permission error) is not
// sufficient reason to clear a valid login. Only retry an unchanged draft
// removal, and only after the server authenticates the same admin again.
export async function request(
  change?: Change,
  previous?: View,
  current = () => true,
  signal?: AbortSignal,
) {
  const send = () =>
    post<View>(change ? "change" : "view", {
      change,
      version: previous?.version,
    }, signal, change?.type === "replaceImport");
  try {
    return await send();
  } catch (error) {
    const status = (error as { status?: number }).status;
    if ((status !== 401 && status !== 403) || !current()) throw error;
    const verified = await resume(signal);
    if (!verified || !current()) throw error;
    if (!change) return verified;
    if (
      !previous ||
      previous.admin !== verified.admin ||
      previous.profile !== verified.profile
    )
      throw Object.assign(
        new Error("Профиль изменился. Откройте график заново."),
        { status: 401 },
      );
    if (status === 403) throw new Error((error as Error).message);
    if (verified.version !== previous.version)
      throw Object.assign(new Error("График изменился."), { status: 409 });
    if (
      verified.admin &&
      (change.type === "discard" ||
        (change.type === "weeks" && change.action === "discard"))
    ) {
      try {
        return await send();
      } catch (second) {
        const retryStatus = (second as { status?: number }).status;
        if (retryStatus !== 401 && retryStatus !== 403) throw second;
      }
    }
    throw new Error("Сеанс активен. Обновите страницу и повторите действие.");
  }
}
export const swapChoices = (give: string, version: number) =>
  post<SwapChoice[]>("options", { give, version });
export const transferChoices = (give: string, version: number) =>
  post<StaffLabel[]>("options", { give, version, mode: "recipients" });

export const getRecipes = () => postWithTimeout<RecipeBook>("recipes", {});
export const academyApi = {
  load: (account: string) => postWithTimeout<Academy>("academy", { action: "load", account }),
  submit: (account: string, work: TrainingSubmission) =>
    postWithTimeout<Assessment>("academy", { ...work, account }),
  practice: (account: string, id: string, checks: boolean[]) =>
    postWithTimeout<Progress>("academy", { action: "practice", account, id, checks }),
  food: (account: string) => postWithTimeout<FoodBook>("academy", { action: "food", account }),
  regulations: (account: string) => postWithTimeout<RegulationBook>("academy", { action: "regulations", account }),
  edit: (account: string, changes: FoodEdit) =>
    postWithTimeout<FoodBook>("academy", { action: "edit-food", account, ...changes }),
};

type PushState = { enabled: boolean; online: boolean };
export const pushApi = {
  status: (account: string, endpoint?: string) =>
    postWithTimeout<PushState & { publicKey: string }>("push", { action: "status", account, endpoint }),
  enable: (account: string, publicKey: string, subscription: PushSubscription) =>
    postWithTimeout<PushState>("push", { action: "enable", account, publicKey, subscription: subscription.toJSON() }),
  disable: (account: string) => postWithTimeout<PushState>("push", { action: "disable", account }),
  test: (account: string, endpoint: string) => postWithTimeout<{ ok: boolean }>("push", { action: "test", account, endpoint }),
};

// Keep individual staff codes out of the roster and background refreshes.
export const getStaffCode = (id: string) => post<{ code: string | null; issued?: boolean }>("staff-code", { id });
export const issuePassword = (id: string) => post<{ password: string }>("issue-password", { id });
export const setStaffPassword = (id: string, password: string) =>
  post<{ ok: true }>("staff-password", { id, password });
export async function setManagerPassword(current: string, password: string) {
  await post("manager-password", { current, password });
  notify("out");
}

export const suppliesApi = {
  access: (disable = false) => post<{ active: boolean; code: string | null }>("buyer-access", { disable }),
  setAccess: (pin: string, password: string) => post<{ ok: boolean }>("buyer-password", { pin, password }),
  directory: () => post<Directory>("supplies", { action: "directory" }),
  supplier: ({ version, catalog }: Directory, entry: Supplier, remove = false) =>
    post<Directory>("supplies", { action: "supplier", version, catalog, entry, remove }),
  daily: (day: string) => post<Daily>("supplies", { action: "daily", day }),
  readDay: (day: string, id: number) => post("supplies", { action: "read-day", day, id }),
  plan: ({ day, token }: Daily, targets: Amounts[]) =>
    post<Daily>("supplies", { action: "plan", day, token, targets }),
  confirm: ({ day, token }: Daily, id: string, undo: boolean) =>
    post<Daily>("supplies", { action: "confirm-order", day, token, id, undo }),
  correct: (correction: Correction) => post<Receipt>("supplies", { ...correction, action: "correct" }),
  catalog: () => postWithTimeout<Catalog>("supplies", { action: "catalog" }),
  edit: (version: number, change: ChangeProduct) =>
    post<Catalog>("supplies", { action: "edit", version, change }),
  submit: (account: string, version: number, data: Submission) =>
    postWithTimeout<Receipt>("supplies", { action: "submit", account, version, ...data }),
  list: (shop?: number, day?: string, before?: number) =>
    post<HistoryPage>("supplies", { action: "list", shop, day, before }),
  open: (id: number) => post<Receipt>("supplies", { action: "open", id }),
};

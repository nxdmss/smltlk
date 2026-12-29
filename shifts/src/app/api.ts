import type { Change, View, SwapChoice } from "@/lib/schedule";
if (location.hash)
  history.replaceState(null, "", location.pathname + location.search);
async function post<T>(action: string, body: object): Promise<T> {
  const response = await fetch("/api/" + action, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    keepalive: action === "logout",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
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
export async function signIn(pin: string) {
  const { view } = await post<{ view: View }>("login", { pin });
  notify("in");
  return view;
}
export async function resume() {
  try {
    if (localStorage.getItem(accountEvent)?.startsWith("out:")) return null;
  } catch {}
  try {
    return await post<View | null>("resume", {});
  } catch (error) {
    if ([401, 403].includes((error as { status: number }).status)) return null;
    throw error;
  }
}
export const request = (change?: Change, version?: number) =>
  post<View>(change ? "change" : "view", { change, version });
export const swapChoices = (give: string, version: number) =>
  post<SwapChoice[]>("options", { give, version });

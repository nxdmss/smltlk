import type { Change, View } from "@/lib/schedule";
if (location.hash)
  history.replaceState(null, "", location.pathname + location.search);
let session = "";
let current = 0;
async function post<T>(
  action: string,
  body: object,
  identity: string,
): Promise<T> {
  const response = await fetch("/api/" + action, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    keepalive: action === "logout",
    headers: {
      "Content-Type": "application/json",
      ...(identity ? { Authorization: "Bearer " + identity } : {}),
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
export function clearAccess() {
  const old = session;
  session = "";
  current++;
  if (old) void post("logout", {}, old).catch(() => {});
}
export async function signIn(pin: string) {
  const count = ++current;
  const result = await post<{ session: string; view: View }>(
    "login",
    { pin },
    "",
  );
  if (count !== current) {
    void post("logout", {}, result.session).catch(() => {});
    throw new Error("Войдите снова.");
  }
  session = result.session;
  return result.view;
}
export const request = (change?: Change, version?: number) =>
  post<View>(change ? "change" : "view", { change, version }, session);

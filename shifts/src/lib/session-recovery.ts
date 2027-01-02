import { validDay, type View } from "./schedule";

// An incomplete success response is a connection error, not a new account
// or a reason to clear the current one. Only /resume can explicitly return null.
export function checkedView(data: View): View {
  if (!data || typeof data.admin !== "boolean" || typeof data.profile !== "string" ||
    !Number.isSafeInteger(data.version) || typeof data.now !== "string" || !validDay(data.now.slice(0, 10)) ||
    !Array.isArray(data.people) || !Array.isArray(data.live) || !Array.isArray(data.board) ||
    !Array.isArray(data.published) || !Array.isArray(data.notices) || !data.drafts || typeof data.drafts !== "object")
    throw new Error("Сервер вернул неполный график. Попробуйте ещё раз.");
  return data;
}

// Only the read-only sign-in check is retried. A tab may be suspended during
// the request or the backoff, and a different tab can sign out at any time.
export function sessionRecovery<T>(
  read: (signal: AbortSignal) => Promise<T>,
  ready: (data: T) => void,
  offline: () => void,
) {
  let waiting = false;
  let pending: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = 3000;

  function pause() {
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
  }
  function stop() {
    waiting = false;
    pause();
  }
  async function retry(replace = false) {
    if (!waiting || (pending && !replace)) return;
    pause();
    const request = new AbortController();
    pending = request;
    let data: T;
    try {
      data = await read(request.signal);
    } catch {
      if (request !== pending) return;
      pending = undefined;
      offline();
      timer = setTimeout(() => void retry(), delay);
      delay = Math.min(delay * 2, 30000);
      return;
    }
    if (request !== pending) return;
    pending = undefined;
    waiting = false;
    ready(data);
  }
  function start() {
    delay = 3000;
    waiting = true;
    void retry(true);
  }
  return { start, retry, pause, stop };
}

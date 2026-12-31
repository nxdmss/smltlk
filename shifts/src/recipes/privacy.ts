// Only use the label already shown to the signed-in person and the server's
// Moscow clock. Never embed an account id, login code or session token.
export function recipeMark(viewer: string, now: string) {
  const label = Array.from(viewer.replace(/[^\p{L}\p{M}\p{N} ·.'’-]/gu, ""));
  const text = label.length > 22 ? [...label.slice(0, 10), "…", ...label.slice(-11)] : label;
  const stamp = now.slice(0, 10).split("-").reverse().join(".") + "  " + now.slice(11, 16);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="188" height="120">
    <g transform="translate(94 60) rotate(-19)" text-anchor="middle" font-family="sans-serif" fill="#13171a">
      <text y="-1" font-size="${text.length > 17 ? 12 : 14}" font-weight="bold">${text.join("")}</text>
      <text y="15" font-size="12">${stamp}</text>
    </g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

type Shortcut = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey">;
export function screenshotShortcut(e: Shortcut) {
  if (e.key === "PrintScreen" || e.code === "PrintScreen") return true;
  if (!e.shiftKey) return false;
  return ((e.metaKey || e.ctrlKey) && e.code === "KeyS") ||
    (e.metaKey && ["Digit3", "Digit4", "Digit5"].includes(e.code));
}

// OS-level captures may never reach the page. Respond synchronously to the
// signals browsers do expose, keeping the existing scroll and input state.
export function protectRecipes(root: HTMLElement) {
  let away = !document.hasFocus();
  let timer: number | undefined;
  function update() {
    if (timer !== undefined) root.dataset.cover = "capture";
    else if (away || document.hidden) root.dataset.cover = "away";
    else delete root.dataset.cover;
  }
  function hide() {
    away = true;
    update();
  }
  function resume() {
    away = !document.hasFocus();
    update();
  }
  function shortcut(event: KeyboardEvent) {
    if (!screenshotShortcut(event)) return;
    event.preventDefault();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = undefined;
      update();
    }, 2500);
    update();
  }
  update();
  window.addEventListener("blur", hide);
  window.addEventListener("pagehide", hide);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("keydown", shortcut, true);
  window.addEventListener("keyup", shortcut, true);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("blur", hide);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("focus", resume);
    window.removeEventListener("pageshow", resume);
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("keydown", shortcut, true);
    window.removeEventListener("keyup", shortcut, true);
    delete root.dataset.cover;
  };
}

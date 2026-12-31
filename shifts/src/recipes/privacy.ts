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

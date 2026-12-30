// Keep native one-finger scrolling and scale only the table, not the page.
export function enableSheetZoom(box: HTMLElement) {
  let scale = 1;
  let start: { distance: number; scale: number; x: number; y: number } | undefined;
  let suppressUntil = 0;

  function fingers(event: TouchEvent) {
    const [a, b] = event.touches;
    const bounds = box.getBoundingClientRect();
    return {
      x: (a.clientX + b.clientX) / 2 - bounds.left - box.clientLeft,
      y: (a.clientY + b.clientY) / 2 - bounds.top - box.clientTop,
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    };
  }

  function begin(event: TouchEvent) {
    if (event.touches.length === 1) suppressUntil = 0;
    if (event.touches.length !== 2 || !Array.from(event.touches).every((t) => box.contains(t.target as Node)))
      return;
    if (event.cancelable) event.preventDefault();
    const { x, y, distance } = fingers(event);
    start = { distance, scale, x: (box.scrollLeft + x) / scale, y: (box.scrollTop + y) / scale };
  }

  function move(event: TouchEvent) {
    if (!start || event.touches.length !== 2) return;
    if (event.cancelable) event.preventDefault();
    const { x, y, distance } = fingers(event);
    scale = Math.max(0.5, Math.min(2, start.scale * distance / start.distance));
    box.style.setProperty("--sheet-zoom", String(scale));
    // Keep the day under the midpoint of the gesture, including during a pan.
    box.scrollLeft = start.x * scale - x;
    box.scrollTop = start.y * scale - y;
  }

  function end() {
    if (start) suppressUntil = performance.now() + 400;
    start = undefined;
  }
  function suppressTap(event: MouseEvent) {
    if (event.detail > 0 && performance.now() < suppressUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
    suppressUntil = 0;
  }

  box.addEventListener("touchstart", begin, { passive: false });
  box.addEventListener("touchmove", move, { passive: false });
  box.addEventListener("touchend", end);
  box.addEventListener("touchcancel", end);
  box.addEventListener("click", suppressTap, true);
  return () => {
    box.removeEventListener("touchstart", begin);
    box.removeEventListener("touchmove", move);
    box.removeEventListener("touchend", end);
    box.removeEventListener("touchcancel", end);
    box.removeEventListener("click", suppressTap, true);
    box.style.removeProperty("--sheet-zoom");
  };
}

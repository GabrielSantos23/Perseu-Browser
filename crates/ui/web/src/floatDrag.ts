// Moving the window from Magnetite's own bars where Windows' title bar does
// not reach (`window_drag`: the app moves it while the button is held).
//
// The floating sidebar and top bar (`?float`) are windows of their own: their
// drag areas would move them, not the window. A press on such an area there
// moves the window instead, as other browsers' bars do. Not the window's own
// sidebar and top bar: their drag areas are the window's title bar already.
import { send } from "./bridge";

export function dragWindowFromFloat(): void {
  document.documentElement.dataset.float = "";
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.detail > 1) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el?.closest(".titlebar-drag") || el.closest(".no-drag, button, a, input, textarea, [role=button]")) return;
    void send({ cmd: "window_drag" });
  });
}

/**
 * The sidebar's empty space moves the window, docked or floating: a press on
 * the space below and around the tabs, not on a tab, button or field. With
 * the top bar on, the sidebar has no band of its own to drag by.
 */
export function dragWindowFromSidebarSpace(): void {
  // The empty space itself, not what is in it; not the edge that resizes it.
  const empty = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target : null;
    return !!el?.matches("[data-side]:not(.sidebar-resizer), .space-list, .hdr, .space-title");
  };
  document.addEventListener("pointerdown", (e) => {
    if (e.button === 0 && e.detail <= 1 && empty(e)) void send({ cmd: "window_drag" });
  });
  // As a title bar: a double-click maximizes the window, or restores it.
  document.addEventListener("dblclick", (e) => {
    if (e.button === 0 && empty(e)) void send({ cmd: "window_maximize" });
  });
}

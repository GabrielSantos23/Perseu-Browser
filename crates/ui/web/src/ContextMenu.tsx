import { useEffect, useRef, useState, type ReactNode } from "react";
import { pageZoom, send } from "./bridge";
import { Back, Forward } from "./Icons";

/** What every row shows. */
interface Row {
  label: string;
  /** A small picture before the label, 16 px. */
  icon?: ReactNode;
  /** Shown on hover in place of the label (which may end in "…"). */
  title?: string;
}

/** A line between groups, a group's name, an action, or a list of its own. */
export type MenuItem =
  | { separator: true }
  | { separator?: false; heading: string }
  | (Row & {
      separator?: false;
      /** Shown, but cannot be picked now. */
      disabled?: boolean;
      /** The one in use, such as the space in front: highlighted. */
      active?: boolean;
      /** A short note at the right edge, such as a time. */
      hint?: string;
      /** A name in a box right after the label, such as the profile a space uses. */
      tag?: string;
      onClick: () => void;
      danger?: boolean;
      /** Ask first: the first click shows this label in place, the second runs `onClick`. */
      confirm?: string;
    })
  /**
   * Opens `items` in the menu's place, below a row that leads back: a long
   * list (one row per space) stays out of the menu, and a menu in the sidebar
   * has no room beside it for one that flies out.
   */
  | (Row & { separator?: false; items: MenuItem[] });

/** The line between groups of a menu. */
export const SEPARATOR: MenuItem = { separator: true };

/**
 * An opened list shows ten rows and half of the next, which tells that it
 * scrolls (macOS shows no scrollbar until then); the row back stays above it.
 */
const LIST_HEIGHT = 10.5 * 28;

/** The height of `items`: 28 px a row (32 in a `large` menu), 9 a line, 26 a heading (see `.menu` in index.css). */
function rowsHeight(items: MenuItem[], large = false): number {
  return items.reduce((h, it) => h + (it.separator ? 9 : "heading" in it ? 26 : large ? 32 : 28), 0);
}

/**
 * Closes on a pick, a key, a click beside it or when its page loses the
 * keyboard (a click into a web page, another app). `takeFocus`: ask for the
 * keyboard on opening, as a right click gives none and without it there is
 * nothing to lose; only for menus in the sidebar, a page or a window of its
 * own has it.
 */
export function ContextMenu({ x, y, items, onClose, takeFocus = false, above = false, large = false, label }: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
  takeFocus?: boolean;
  /** Open upwards with its bottom edge at `y` (a menu of a footer button). */
  above?: boolean;
  /** Wider, taller rows with room for icons and shortcuts (the sidebar's own menus). */
  large?: boolean;
  /** The menu's name for screen readers. */
  label?: string;
}) {
  useEffect(() => {
    if (takeFocus) send({ cmd: "focus_sidebar" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const box = useRef<HTMLDivElement>(null);
  // Closed from the keyboard, focus goes back to what had it (the button that opened the menu).
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const menu = box.current;
    return () => {
      if (menu?.contains(document.activeElement) || document.activeElement === document.body) before?.focus?.();
    };
  }, []);
  useEffect(() => {
    const close = () => onClose();
    // Up and Down move between the rows that can be picked, Return or Space
    // picks the focused one; any other key closes, as before.
    const key = (e: KeyboardEvent) => {
      const rows = [...(box.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
      const at = rows.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        rows[at < 0 ? (step > 0 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length]?.focus();
      } else if ((e.key === "Enter" || e.key === " ") && at >= 0) {
        // The focused row's own click.
      } else {
        close();
      }
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const [armed, setArmed] = useState<number | null>(null);
  // The list opened from a row of the menu, if one is.
  const [open, setOpen] = useState<{ label: string; items: MenuItem[] } | null>(null);
  // `x`, `y` and the window in the menu's own px (see `pageZoom`), so it
  // opens at the pointer and stays inside at every text size; taller than
  // the window, it starts at its top and scrolls.
  const zoom = pageZoom();
  const room = window.innerHeight / zoom - 16;
  // The padding, then the rows; an opened list has its row back and line above.
  const height = Math.min(room, 8 + (open ? 28 + 9 + Math.min(LIST_HEIGHT, rowsHeight(open.items, large)) : rowsHeight(items, large)));
  // Never wider than the window: in a narrow sidebar a wider menu ran past
  // its edge, under the pages, which are windows above it.
  const width = Math.min(large ? 248 : 208, window.innerWidth / zoom - 8);
  const left = Math.max(4, Math.min(x / zoom, window.innerWidth / zoom - width - 4));
  const top = Math.max(8, Math.min(above ? y / zoom - height : y / zoom, window.innerHeight / zoom - height - 8));
  const showList = (list: { label: string; items: MenuItem[] } | null) => {
    setArmed(null);
    setOpen(list);
  };
  const row = (it: MenuItem, i: number) =>
    it.separator ? (
      <hr key={i} />
    ) : "heading" in it ? (
      <div key={i} className="menu-heading" role="presentation">{it.heading}</div>
    ) : "items" in it ? (
      <button key={i} role="menuitem" aria-haspopup="menu" title={it.title ?? it.label} onClick={() => showList({ label: it.label, items: it.items })}>
        {it.icon}
        <span>{it.label}</span>
        <Forward className="hint" />
      </button>
    ) : (
      <button
        key={i}
        role="menuitem"
        title={it.title ?? (it.tag ? `${it.label} · ${it.tag}` : it.label)}
        data-danger={it.danger || undefined}
        data-active={it.active || undefined}
        aria-current={it.active || undefined}
        disabled={it.disabled}
        onClick={() => {
          if (it.confirm && armed !== i) {
            setArmed(i);
            return;
          }
          it.onClick();
          onClose();
        }}
      >
        {it.icon}
        <span>{armed === i ? it.confirm : it.label}</span>
        {it.tag && <span className="tag">{it.tag}</span>}
        {it.hint && <span className="hint">{it.hint}</span>}
      </button>
    );
  return (
    // Keyed by what it shows, so a menu scrolled in a short window starts at its top again.
    <div key={open ? "open" : "menu"} ref={box} role="menu" aria-label={label} className={`menu scroll no-drag${large ? " large" : ""}`} style={{ left, top, minWidth: width, maxWidth: width, ["--menu-room" as string]: `${room}px` }} onMouseDown={(e) => e.stopPropagation()}>
      {open ? (
        <>
          <button className="menu-back" title={open.label} onClick={() => showList(null)}>
            <Back />
            <span>{open.label}</span>
          </button>
          <hr />
          <div className="scroll" style={{ maxHeight: LIST_HEIGHT }}>
            {open.items.map(row)}
          </div>
        </>
      ) : (
        items.map(row)
      )}
    </div>
  );
}

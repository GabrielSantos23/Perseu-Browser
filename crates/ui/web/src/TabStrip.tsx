// The strip of tabs across the top (Settings → Appearance → "Tabs on top",
// and in line in the compact bar): the active space's tabs, pinned ones
// first, folders as chips that open their first tab. A click activates, a
// middle-click or the ✕ closes. What does not fit waits behind the overflow
// button — a menu below the bar, like the bar's other pop-ups — while the
// tab in front always stays in sight. Empty strip drags the window.
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Close, Dots, FolderIcon, Plus } from "./Icons";
import { Favicon } from "./Favicon";
import { indexAfterTaking } from "./dnd";
import { pageZoom, send, type Id, type SidebarNode, type Space, type UiState } from "./bridge";
import { t } from "./i18n";
import { keysHint } from "./settings/shortcutKeys";

/** The least a tab takes in the strip (favicon, a readable stretch of title,
 * the ✕), in points: fewer, readable tabs, the rest behind the overflow button. */
const MIN_SLOT = 110;
/** What the + button after the tabs takes. */
const PLUS_SLOT = 34;
/** A pinned tab shows its icon alone: what it takes, gap included. */
const PINNED_SLOT = 44;

/** One entry of the strip: a pinned tab or folder, or a Today tab. */
interface StripItem {
  id: Id;
  title: string;
  url: string;
  pinned: boolean;
  folder: boolean;
  unread: boolean;
  /** A folder's contents, for opening its first tab. */
  children?: SidebarNode[];
}

function stripItems(space: Space | undefined): StripItem[] {
  if (!space) return [];
  const out: StripItem[] = [];
  const walk = (nodes: SidebarNode[], pinned: boolean) => {
    for (const n of nodes) {
      if (n.kind === "folder") out.push({ id: n.id, title: n.title, url: "", pinned, folder: true, unread: false, children: n.children });
      else out.push({ id: n.id, title: n.title, url: n.url, pinned, folder: false, unread: n.unread });
    }
  };
  walk(space.pinned, true);
  for (const tab of space.today) out.push({ id: tab.id, title: tab.title, url: tab.url, pinned: false, folder: false, unread: tab.unread });
  return out;
}

/** Every tab inside `nodes`, folders inside them included, in order. */
function tabsIn(nodes: SidebarNode[]): Id[] {
  return nodes.flatMap((n) => (n.kind === "tab" ? [n.id] : tabsIn(n.children)));
}

// The tab's preview below the strip (`TabPreview.tsx`), as the sidebar's
// rows show it: after the pointer rests on a tab a moment; moving on to the
// next tab swaps it quickly.
let previewTimer = 0;
let previewClose = 0;
let previewShown = false;
function previewSoon(id: Id, tab: HTMLElement) {
  window.clearTimeout(previewTimer);
  window.clearTimeout(previewClose);
  const r = tab.getBoundingClientRect();
  const zoom = pageZoom();
  previewTimer = window.setTimeout(() => {
    previewShown = true;
    void send({ cmd: "tab_preview", id, x: r.left * zoom, y: (r.bottom + 6) * zoom });
  }, previewShown ? 120 : 600);
}
function previewEnd(now = false) {
  window.clearTimeout(previewTimer);
  if (!previewShown) return;
  window.clearTimeout(previewClose);
  const close = () => {
    previewShown = false;
    void send({ cmd: "tab_preview" });
  };
  if (now) close();
  else previewClose = window.setTimeout(close, 150);
}

// A tab dragged along the strip to a new place: its id while the drag
// lasts, and the tab it would land before or after.
let dragged: Id | null = null;

export function TabStrip({ state, plus = true }: { state: UiState; plus?: boolean }) {
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  const items = stripItems(space);
  const box = useRef<HTMLDivElement>(null);
  // The strip's width in points: how many tabs fit depends on it.
  const [avail, setAvail] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setAvail(el.getBoundingClientRect().width);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // What fits now; the tab in front stays in sight, the rest wait in the
  // overflow menu.
  // Pinned tabs, icons alone, come first and always show; the rest share what is left.
  const pinnedTabs = items.filter((i) => i.pinned && !i.folder).length;
  const left = avail - PLUS_SLOT - pinnedTabs * PINNED_SLOT;
  const fit = avail > MIN_SLOT + PLUS_SLOT ? pinnedTabs + Math.max(1, Math.floor(left / MIN_SLOT)) : items.length;
  let shown = items.slice(0, fit);
  let hidden = items.slice(fit);
  const at = state.active_tab ? items.findIndex((i) => i.id === state.active_tab) : -1;
  if (at >= fit && shown.length > 0) {
    const pushed = shown[shown.length - 1]!;
    shown = [...shown.slice(0, -1), items[at]!];
    hidden = [pushed, ...hidden.filter((i) => i.id !== items[at]!.id)];
  }
  const overflow = (ev: React.MouseEvent) => {
    if (hidden.length === 0) return;
    const r = ev.currentTarget.getBoundingClientRect();
    send({
      cmd: "top_bar_popup",
      popup: "strip",
      id: hidden.map((i) => i.id).join(","),
      x: Math.round(r.left),
      y: Math.round(r.bottom + 4),
      width: 300,
      height: 8 + hidden.length * 28,
    });
  };
  const newTab = `${t("common.new_tab")}${keysHint(state.keys, "new_tab")}`;
  return (
    <div ref={box} className="strip titlebar-drag">
      {shown.map((item) => (
        <StripTab key={item.id} item={item} state={state} items={items} space={space?.id ?? ""} />
      ))}
      {hidden.length > 0 && (
        <button
          className="strip-more no-drag"
          onClick={overflow}
          title={t("page.top_bar.more_tabs", { count: hidden.length })}
          aria-label={t("page.top_bar.more_tabs", { count: hidden.length })}
          aria-haspopup="menu"
        >
          <Dots width={15} height={15} />
        </button>
      )}
      {plus && (
        <button className="ib no-drag strip-new" title={newTab} aria-label={t("common.new_tab")} onClick={() => send({ cmd: "open_palette", mode: "new" })}>
          <Plus />
        </button>
      )}
    </div>
  );
}

function StripTab({ item, state, items, space }: { item: StripItem; state: UiState; items: StripItem[]; space: Id }) {
  // Where a tab dragged over this one lands: before or after it.
  const [drop, setDrop] = useState<"before" | "after" | null>(null);
  const draggedItem = () => items.find((i) => i.id === dragged);
  // Only within its own list: pinned tabs among the pinned, Today's among Today's.
  const accepts = () => {
    const from = draggedItem();
    return !!from && from.id !== item.id && from.pinned === item.pinned;
  };
  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (!accepts()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const r = e.currentTarget.getBoundingClientRect();
      setDrop(e.clientX < r.left + r.width / 2 ? "before" : "after");
    },
    onDragLeave: () => setDrop(null),
    onDrop: (e: React.DragEvent) => {
      const from = draggedItem();
      const side = drop;
      setDrop(null);
      if (!from || !accepts() || !side) return;
      e.preventDefault();
      const list = items.filter((i) => i.pinned === item.pinned);
      const at = list.findIndex((i) => i.id === item.id) + (side === "after" ? 1 : 0);
      void send({ cmd: "move_tab", id: from.id, space, section: item.pinned ? "pinned" : "today", index: indexAfterTaking(list, [from.id], at) });
    },
  };
  const rt = state.runtime[item.id];
  const active = state.active_tab === item.id;
  const close = () => void send({ cmd: "close_tab", id: item.id });
  if (item.folder) {
    // Its tabs, folders inside it included, as a menu below the chip: the
    // overflow's list (`TopBarPopup`, "strip").
    const open = (ev: React.MouseEvent) => {
      const ids = tabsIn(item.children ?? []);
      if (ids.length === 0) return;
      const r = ev.currentTarget.getBoundingClientRect();
      send({ cmd: "top_bar_popup", popup: "strip", id: ids.join(","), x: Math.round(r.left), y: Math.round(r.bottom + 4), width: 300, height: 8 + ids.length * 28 });
    };
    return (
      <button
        className="strip-tab no-drag"
        data-active={active || undefined}
        data-drop={drop ?? undefined}
        {...dropProps}
        data-folder
        title={item.title}
        aria-label={item.title}
        aria-haspopup="menu"
        onClick={open}
      >
        <span className="favicon"><FolderIcon width={15} height={15} /></span>
        <span className="title truncate">{item.title}</span>
        <ChevronDown width={12} height={12} />
      </button>
    );
  }
  // The sidebar row's right-click menu, as a window at the pointer.
  const menu = (e: React.MouseEvent) => {
    e.preventDefault();
    previewEnd(true);
    send({ cmd: "top_bar_popup", popup: "tab_menu", id: item.id, x: Math.round(e.clientX), y: Math.round(e.clientY), width: 260, height: 420 });
  };
  return (
    <div
      className="strip-tab no-drag"
      data-active={active || undefined}
      data-pinned={item.pinned || undefined}
      data-unread={item.unread && !active ? true : undefined}
      data-drop={drop ?? undefined}
      draggable
      onDragStart={(e) => {
        dragged = item.id;
        previewEnd(true);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/uri-list", item.url);
      }}
      onDragEnd={() => {
        dragged = null;
      }}
      {...dropProps}
      onContextMenu={menu}
      onMouseEnter={(e) => previewSoon(item.id, e.currentTarget)}
      onMouseLeave={() => previewEnd()}
    >
      <button
        className="strip-pick"
        title={item.pinned ? item.title : undefined}
        aria-label={item.title}
        aria-current={active ? "page" : undefined}
        onClick={() => {
          previewEnd(true);
          if (item.id !== state.active_tab) void send({ cmd: "activate_tab", id: item.id });
        }}
        onAuxClick={(e) => e.button === 1 && close()}
      >
        <Favicon url={item.url} src={rt?.favicon} loading={rt?.loading} />
        {!item.pinned && <span className="title truncate">{item.title}</span>}
      </button>
      {!item.pinned && (
        <button className="strip-close" title={t("common.close")} aria-label={`${t("common.close")}: ${item.title}`} onClick={close}>
          <Close width={13} height={13} />
        </button>
      )}
    </div>
  );
}

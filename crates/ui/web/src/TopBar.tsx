// The top bar (magnetite://ui/topbar): with Settings → Appearance → Top bar
// on, it spans the window above the sidebar and the pages and takes over the
// sidebar's top rows: the sidebar button, back, forward and reload, the
// address, pinned extensions and, outside macOS, the window buttons.
// Empty space drags the window; a double-click there maximizes it.
//
// Its shape (Settings → Appearance → Layout): the classic single bar;
// "tabs on top", the strip of the active space's tabs with the row of the
// navigation, the address and the actions below it; or "compact", one row
// with the tabs in line, whose address shows in full — with a row of the
// page's title and the actions below — while the pointer is on it. The last
// two have no sidebar.
import { dragWindowFromFloat } from "./floatDrag";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AddressRow } from "./AddressRow";
import { CompactAddress } from "./CompactAddress";
import { Favicon } from "./Favicon";
import { BookmarkButton } from "./BookmarkButton";
import { SpaceButton } from "./SpaceButton";
import { TabStrip } from "./TabStrip";
import { record } from "./recorder";
import { Back, Close, DownloadIcon, Forward, Maximize, Minus, Reload, SidebarIcon, SplitIcon } from "./Icons";
import { PinnedExtensions, SLOT } from "./PinnedExtensions";
import { windowBackground } from "./backgrounds";
import { IS_WINDOWS, onCapture, accentCss, pageZoom, applyAppearance, dockedSide, findTab, hostOf, keyLabel, lookOf, onRecord, send, subscribe, type TabRuntime, type UiState } from "./bridge";
import { rich, t } from "./i18n";
import { keysHint } from "./settings/shortcutKeys";
import { useSidebarShortcuts } from "./useSidebarShortcuts";

/**
 * `magnetite://ui/topbar?float`: the top bar floating over the pages while it
 * hides itself. Its window grows down from the window's top as it slides out
 * (floatbar.rs), so the bar sits at the window's bottom edge, at full height.
 */
const FLOAT = new URLSearchParams(location.search).has("float");
// The top bar's page only: this module loads with every page of the UI.
if (FLOAT && location.pathname.startsWith("/topbar")) dragWindowFromFloat();
/** The bar's height in points (`Engine::TOP_BAR_HEIGHT`). */
const BAR_HEIGHT = 42;

/** The event the app sends the top bar when the command menu opens in the
 * page input (`Engine::open_top_bar_command_menu`). */
const COMMAND_MENU_EVENT = "magnetite-command-menu";

/** The least the address keeps beside pinned extensions, in points. */
const ADDRESS_MIN = 240;
/** What the bar holds besides the address and the extensions: the room for
 * the traffic lights (or the left padding), four buttons, the two gaps, the
 * right padding and, outside macOS, the three window buttons. */
const RESERVED = 8 + 4 * SLOT + 2 * 8 + 8 + (IS_WINDOWS ? 3 * 46 : 8 + 3 * SLOT);
/** What the tabs layouts' rows hold besides the address and the extensions:
 * the space button, its gap, four buttons, the star and the downloads, the
 * gaps, the paddings and, outside macOS, the three window buttons. */
const RESERVED_TABS = 112 + 6 * SLOT + 2 * 8 + 8 + (IS_WINDOWS ? 3 * 46 : 8 + 3 * SLOT);

/** A bar's pop-ups are windows of their own: nothing opens in here. */
const noop = () => {};

export function TopBar() {
  const [state, setState] = useState<UiState | null>(null);
  useEffect(() => subscribe(setState), []);
  useEffect(() => {
    send({ cmd: "get_state" }).then((s) => window.__magnetite?.setState(s));
  }, []);
  useSidebarShortcuts(false, () => {});
  useEffect(() => onRecord(() => void record()), []);
  // The window's width in points: how many pinned extensions fit depends on it.
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    const measure = () => setWidth(window.innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const appearance = state?.settings.appearance;
  useLayoutEffect(() => {
    if (appearance) applyAppearance(appearance);
  }, [appearance]);
  // The compact bar's address is on the pointer: it shows in full, and the
  // row with the page's title and the actions shows below. A short wait
  // before it goes again, so the way from the address to that row keeps it.
  const [expanded, setExpanded] = useState(false);
  const leave = useRef(0);
  const expand = useCallback((on: boolean) => {
    window.clearTimeout(leave.current);
    if (on) {
      setExpanded(true);
      void send({ cmd: "top_bar_expand", on: true });
    } else {
      leave.current = window.setTimeout(() => {
        setExpanded(false);
        void send({ cmd: "top_bar_expand", on: false });
      }, 160);
    }
  }, []);
  useEffect(() => () => window.clearTimeout(leave.current), []);
  // The command menu in the page input: the app asks for it (the new-tab
  // key, Settings → Assistant). It opens as the palette's window laid over
  // the address, its input where the address is and its results dropping
  // down over the page, which stays where it is (`top_bar_palette`).
  useEffect(() => {
    const open = () => {
      const el = document.querySelector(".topbar-address, .compact-address");
      if (!el || FLOAT) return;
      const r = el.getBoundingClientRect();
      const width = Math.max(520, Math.round(r.width));
      void send({ cmd: "top_bar_palette", x: Math.round(r.left), y: Math.round(r.top + r.height / 2 - 22), width });
    };
    window.addEventListener(COMMAND_MENU_EVENT, open);
    return () => window.removeEventListener(COMMAND_MENU_EVENT, open);
  }, []);

  // A capture's result shows in the sidebar; the tabs layouts have none, so
  // here it opens as a pop-up below the bar, at its right.
  const noSidebar = (state?.settings.appearance.top_bar_style ?? "classic") !== "classic";
  useEffect(() => {
    if (!noSidebar || FLOAT) return;
    return onCapture((e) => {
      if (e.kind !== "ready" && e.kind !== "failed") return;
      const width = 320;
      void send({
        cmd: "top_bar_popup",
        popup: "capture",
        id: e.kind === "failed" ? e.error : undefined,
        x: Math.round(window.innerWidth - width - 12),
        y: Math.round(window.innerHeight + 8),
        width,
        height: 280,
      });
    });
  }, [noSidebar]);

  if (!state) return <div className="h-full" />;
  const style = state.settings.appearance.top_bar_style ?? "classic";
  if (style === "tabs") return <TabsBar state={state} width={width} />;
  if (style === "compact") return <CompactBar state={state} width={width} expanded={expanded} expand={expand} />;
  return <ClassicBar state={state} width={width} />;
}

/** The classic top bar, as it has always been — and the floating copy while
 * it hides itself. */
function ClassicBar({ state, width }: { state: UiState; width: number }) {
  const openMenu = useCallback(() => {}, []);
  const activeRt = state.active_tab ? state.runtime[state.active_tab] : undefined;
  // Back, forward and reload act on the page in front: the peek while one is open.
  const frontRt = state.peek ? state.peek.runtime : activeRt;
  const activeItem = state.active_tab ? findTab(state, state.active_tab) : null;
  // Focus rings take the active space's colour, as in the sidebar.
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  // Extensions that would squeeze the address wait behind the button at the
  // end of the icons. Lengths on the page grow with the text size: the one
  // this render's state asks for, which `applyAppearance` sets after it.
  const zoom = state.settings.appearance.text_scale / 100;
  const room = Math.max(0, Math.floor((width / zoom - RESERVED - ADDRESS_MIN) / SLOT));
  return (
    <div
      className="topbar titlebar-drag"
      style={{ ...(FLOAT ? { position: "absolute", left: 0, right: 0, bottom: 0, height: BAR_HEIGHT / pageZoom() } : {}), ["--space" as string]: accentCss(space?.accent), ["--bg" as string]: state.chrome, ...windowBackground("topbar", state.chrome, state.active_space, lookOf(state.settings.appearance, state.active_space), dockedSide(state.settings.appearance), space?.accent) }}
      onDoubleClick={(e) => e.target === e.currentTarget && send({ cmd: "window_maximize" })}
    >
      <div className={`flex shrink-0 items-center gap-0.5 pl-2`}>
        <button className="ib no-drag" onClick={() => send({ cmd: "toggle_sidebar" })} title={`${state.sidebar_visible ? t("page.top_bar.hide_sidebar") : t("page.top_bar.show_sidebar")}${keysHint(state.keys, "toggle_sidebar")}`}><SidebarIcon /></button>
        <NavButtons frontRt={frontRt} reloadable={!!activeItem || !!state.peek} />
      </div>

      {/* The address, or the peek's controls in the same place so nothing moves. */}
      <div className="topbar-address">
        {state.peek ? <PeekPill state={state} /> : (
          <AddressRow state={state} item={activeItem} rt={activeRt} onEdit={() => send({ cmd: "open_palette", mode: activeItem ? "navigate" : "new" })} openMenu={openMenu} popups />
        )}
      </div>

      <div className={`flex shrink-0 items-center gap-0.5 ${IS_WINDOWS ? "self-stretch" : ""}`}>
        <PinnedExtensions state={state} openMenu={openMenu} room={room} />
        <WindowButtons />
      </div>
    </div>
  );
}

/** "Tabs on top": the strip of the space's tabs, and below it the row with
 * the navigation, the address and the actions. */
function TabsBar({ state, width }: { state: UiState; width: number }) {
  const openMenu = useCallback(() => {}, []);
  const activeRt = state.active_tab ? state.runtime[state.active_tab] : undefined;
  const frontRt = state.peek ? state.peek.runtime : activeRt;
  const activeItem = state.active_tab ? findTab(state, state.active_tab) : null;
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  const zoom = state.settings.appearance.text_scale / 100;
  const room = Math.max(0, Math.floor((width / zoom - RESERVED_TABS - ADDRESS_MIN) / SLOT));
  const maximize = (e: React.MouseEvent) => e.target === e.currentTarget && send({ cmd: "window_maximize" });
  return (
    <div
      className="topbar stacked tabsbar titlebar-drag"
      style={{ ["--space" as string]: accentCss(space?.accent), ["--bg" as string]: state.chrome, ...windowBackground("topbar", state.chrome, state.active_space, lookOf(state.settings.appearance, state.active_space), dockedSide(state.settings.appearance), space?.accent) }}
    >
      <div className="bar-row" onDoubleClick={maximize}>
        <SpaceButton state={state} />
        <TabStrip state={state} />
        <WindowButtons />
      </div>
      <div className="bar-row" onDoubleClick={maximize}>
        <NavButtons frontRt={frontRt} reloadable={!!activeItem || !!state.peek} />
        <div className="topbar-address">
          {state.peek ? <PeekPill state={state} /> : (
            <AddressRow state={state} item={activeItem} rt={activeRt} onEdit={() => send({ cmd: "open_palette", mode: activeItem ? "navigate" : "new" })} openMenu={openMenu} popups />
          )}
        </div>
        <BarActions state={state} room={room} />
      </div>
    </div>
  );
}

/** "Compact": one row — the space, the navigation, the address and the tabs
 * in line. While the pointer is on the address it shows in full, and the row
 * with the page's title and the actions shows below. */
function CompactBar({ state, width, expanded, expand }: { state: UiState; width: number; expanded: boolean; expand: (on: boolean) => void }) {
  const activeRt = state.active_tab ? state.runtime[state.active_tab] : undefined;
  const frontRt = state.peek ? state.peek.runtime : activeRt;
  const activeItem = state.active_tab ? findTab(state, state.active_tab) : null;
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  const zoom = state.settings.appearance.text_scale / 100;
  const room = Math.max(0, Math.floor((width / zoom - RESERVED_TABS - ADDRESS_MIN) / SLOT));
  const maximize = (e: React.MouseEvent) => e.target === e.currentTarget && send({ cmd: "window_maximize" });
  return (
    <div
      className="topbar stacked compactbar titlebar-drag"
      style={{ ["--space" as string]: accentCss(space?.accent), ["--bg" as string]: state.chrome, ...windowBackground("topbar", state.chrome, state.active_space, lookOf(state.settings.appearance, state.active_space), dockedSide(state.settings.appearance), space?.accent) }}
      onMouseLeave={() => expand(false)}
    >
      <div className="bar-row" onDoubleClick={maximize}>
        <SpaceButton state={state} />
        <NavButtons frontRt={frontRt} reloadable={!!activeItem || !!state.peek} />
        <div className="compact-address" data-expanded={expanded || undefined}>
          {state.peek ? <PeekPill state={state} /> : (
            <CompactAddress
              state={state}
              item={activeItem}
              rt={activeRt}
              onEdit={() => send({ cmd: "open_palette", mode: activeItem ? "navigate" : "new" })}
              onHover={expand}
            />
          )}
        </div>
        <TabStrip state={state} />
        <WindowButtons />
      </div>
      {expanded && (
        <div className="bar-row bar-row-title no-drag" onMouseEnter={() => expand(true)}>
          <span className="bar-title">
            {activeItem && !state.peek && <Favicon url={activeItem.url} src={activeRt?.favicon} loading={activeRt?.loading} />}
            <span className="truncate">{state.peek?.title || activeItem?.title || ""}</span>
          </span>
          <BarActions state={state} room={room} />
        </div>
      )}
    </div>
  );
}

/** Back, forward and reload: the page in front, the peek while one is open.
 * A middle-click opens the history entry in a new tab. */
function NavButtons({ frontRt, reloadable }: { frontRt: TabRuntime | undefined; reloadable: boolean }) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button className="ib no-drag" disabled={!frontRt?.can_go_back} onClick={() => send({ cmd: "go_back" })} onAuxClick={(e) => e.button === 1 && send({ cmd: "open_history_tab", step: -1 })} title={t("page.top_bar.back", { keys: keyLabel("⌘[", "Alt+←") })}><Back /></button>
      <button className="ib no-drag" disabled={!frontRt?.can_go_forward} onClick={() => send({ cmd: "go_forward" })} onAuxClick={(e) => e.button === 1 && send({ cmd: "open_history_tab", step: 1 })} title={t("page.top_bar.forward", { keys: keyLabel("⌘]", "Alt+→") })}><Forward /></button>
      <button className="ib no-drag" disabled={!reloadable} onClick={() => send({ cmd: "reload" })} onAuxClick={(e) => e.button === 1 && send({ cmd: "open_history_tab", step: 0 })} title={t("page.top_bar.reload", { keys: keyLabel("⌘R") })}><Reload /></button>
    </div>
  );
}

/** The bookmark button, the pinned extensions and the downloads, at a row's
 * right end. The pop-ups open as windows below the bar. */
function BarActions({ state, room }: { state: UiState; room: number }) {
  const activeItem = state.active_tab ? findTab(state, state.active_tab) : null;
  return (
    <div className={`flex shrink-0 items-center gap-0.5 ${IS_WINDOWS ? "" : "pr-2"}`}>
      <BookmarkButton state={state} item={activeItem} />
      <PinnedExtensions state={state} openMenu={noop} room={room} />
      <button
        className="ib no-drag"
        title={t("sidebar.downloads_button.label")}
        aria-label={t("sidebar.downloads_button.label")}
        aria-haspopup="dialog"
        onClick={(ev) => {
          const r = ev.currentTarget.getBoundingClientRect();
          void send({ cmd: "top_bar_popup", popup: "downloads", x: Math.round(r.right - 320), y: Math.round(r.bottom + 4), width: 320, height: 420 });
        }}
      >
        <DownloadIcon width={16} height={16} />
      </button>
    </div>
  );
}

/** The peek's controls in the address's place, so nothing moves. */
function PeekPill({ state }: { state: UiState }) {
  return (
    <div className="urlbar no-drag" data-peek>
      <span className="min-w-0 flex-1 truncate">{rich("page.top_bar.peek", { muted: (s) => <span className="text-[var(--muted)]">{s}</span>, title: state.peek!.title || hostOf(state.peek!.url) })}</span>
      <button className="h-6 shrink-0 rounded-md bg-white/10 px-2 text-[12px] font-medium hover:bg-white/15" title={t("page.top_bar.keep_title", { keys: keyLabel("⌘O") })} onClick={() => send({ cmd: "peek_to_tab" })}>{t("page.top_bar.keep")}</button>
      <button className="ib sm shrink-0" title={t("page.top_bar.open_split")} aria-label={t("page.top_bar.open_split")} onClick={() => send({ cmd: "peek_to_split" })}><SplitIcon width={14} height={14} /></button>
      <button className="ib sm shrink-0" title={t("page.top_bar.close_peek")} onClick={() => send({ cmd: "close_peek" })}><Close width={14} height={14} /></button>
    </div>
  );
}

/** The window's buttons: Windows-style caption buttons, or icon buttons. */
function WindowButtons() {
  if (IS_WINDOWS) {
    return (
      // Windows' caption buttons, full bar height, flush with the window's
      // corner. Drawn, not Segoe Fluent Icons' glyphs: the font draws nothing
      // in these pages.
      <div className="caption-buttons no-drag">
        <button onClick={() => send({ cmd: "window_minimize" })} title={t("page.top_bar.minimize")} aria-label={t("page.top_bar.minimize")}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M0 5.5h10" stroke="currentColor" /></svg>
        </button>
        <button onClick={() => send({ cmd: "window_maximize" })} title={t("page.top_bar.maximize")} aria-label={t("page.top_bar.maximize")}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><rect x="0.5" y="0.5" width="9" height="9" rx="1" fill="none" stroke="currentColor" /></svg>
        </button>
        <button data-kind="close" onClick={() => send({ cmd: "window_close" })} title={t("common.close")} aria-label={t("common.close")}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" /></svg>
        </button>
      </div>
    );
  }
  return (
    <div className="ml-2 flex items-center gap-0.5 pr-2">
      <button className="ib no-drag" onClick={() => send({ cmd: "window_minimize" })} title={t("page.top_bar.minimize")} aria-label={t("page.top_bar.minimize")}><Minus /></button>
      <button className="ib no-drag" onClick={() => send({ cmd: "window_maximize" })} title={t("page.top_bar.maximize")} aria-label={t("page.top_bar.maximize")}><Maximize /></button>
      <button className="ib no-drag window-close" onClick={() => send({ cmd: "window_close" })} title={t("common.close")} aria-label={t("common.close")}><Close /></button>
    </div>
  );
}

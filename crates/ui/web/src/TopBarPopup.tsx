// The top bar's pop-ups (magnetite://ui/popup?kind=…): the site panel, the
// copy menu, an extension's menu, the list of extensions without an icon, the spaces, the strip's overflow tabs, the downloads and the developer
// tools' panels, each in a window just below the top bar, which is too short
// to hold them. Closes on Esc, on a pick or when it loses the keyboard.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { useDismiss } from "./dismiss";
import { EmulationPanel, TimezonePanel } from "./DevBar";
import { extensionMenu, ExtensionsPanel } from "./PinnedExtensions";
import { SitePanel } from "./SitePanel";
import { DownloadList } from "./DownloadsView";
import { CaptureToast } from "./CaptureToast";
import { Favicon } from "./Favicon";
import { spaceMenuItems } from "./spaceMenu";
import { tabMenu, type RowContext } from "./Rows";
import { accentCss, applyAppearance, findTab, findTabInSpace, hostOf, send, splitIds, subscribe, type CaptureEvent, type CaptureInfo, type DownloadEntry, type LinkVariant, type UiState } from "./bridge";
import { t } from "./i18n";

const params = new URLSearchParams(location.search);
const KIND = params.get("kind");
const ID = params.get("id");

const copy = (variant: LinkVariant) => () => void send({ cmd: "copy_link", variant, notify: true });
const COPY_ITEMS: MenuItem[] = [
  { label: t("page.copy_menu.link"), onClick: copy("clean") },
  { label: t("page.copy_menu.original"), onClick: copy("original") },
  { label: t("page.copy_menu.markdown"), onClick: copy("markdown") },
];

export function TopBarPopup() {
  const [state, setState] = useState<UiState | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => void send({ cmd: "palette_close" }), []);
  useEffect(() => subscribe(setState), []);
  useEffect(() => {
    document.documentElement.dataset.window = "";
    send({ cmd: "get_state" }).then((s) => window.__magnetite?.setState(s));
  }, []);
  const appearance = state?.settings.appearance;
  useLayoutEffect(() => {
    if (appearance) applyAppearance(appearance);
  }, [appearance]);
  // Focus rings take the active space's colour, as in the sidebar.
  const accent = state && accentCss(state.sidebar.spaces.find((s) => s.id === state.active_space)?.accent);
  useLayoutEffect(() => {
    if (accent) document.documentElement.style.setProperty("--space", accent);
  }, [accent]);
  // Menus take the window's colour, the space's tint, as in the sidebar.
  const chrome = state?.chrome;
  useLayoutEffect(() => {
    if (chrome) document.documentElement.style.setProperty("--bg", chrome);
  }, [chrome]);
  // The window fits what it shows (the site panel's rows change with the page).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => void send({ cmd: "palette_resize", height: Math.ceil(el.getBoundingClientRect().height) });
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [state !== null]);

  if (!state) return null;
  if (KIND === "site") {
    const item = state.active_tab ? findTab(state, state.active_tab) : null;
    if (!item) return null;
    return (
      <div ref={root}>
        <SitePanel state={state} item={item} rt={state.runtime[item.id]} onClose={close} inWindow />
      </div>
    );
  }
  if (KIND === "emulate" || KIND === "timezone") {
    const emulation = state.active_tab ? state.runtime[state.active_tab]?.dev.emulation : undefined;
    if (!emulation) return null;
    const Panel = KIND === "emulate" ? EmulationPanel : TimezonePanel;
    return (
      <div ref={root}>
        <Panel emulation={emulation} onClose={close} />
      </div>
    );
  }
  if (KIND === "extensions") {
    return (
      <div ref={root} className="ext-pop">
        <ExtensionsWindow state={state} onClose={close} />
      </div>
    );
  }
  if (KIND === "spaces") {
    return (
      <div ref={root}>
        <SpacesWindow state={state} onClose={close} />
      </div>
    );
  }
  if (KIND === "downloads") {
    return (
      <div ref={root} className="ext-pop downloads-pop-window">
        <DownloadsWindow onClose={close} />
      </div>
    );
  }
  if (KIND === "capture") {
    return (
      <div ref={root} className="capture-pop-window">
        <CapturePopup onClose={close} />
      </div>
    );
  }
  if (KIND === "tab_menu") {
    return (
      <div ref={root}>
        <TabMenuWindow state={state} id={ID ?? ""} onClose={close} />
      </div>
    );
  }
  if (KIND === "strip") {
    const ids = (ID ?? "").split(",").filter(Boolean);
    if (ids.length === 0) return null;
    const items: MenuItem[] = ids.map((id) => {
      const tab = findTab(state, id);
      return {
        label: tab?.title || hostOf(tab?.url ?? ""),
        icon: tab ? <Favicon url={tab.url} src={state.runtime[tab.id]?.favicon} /> : undefined,
        onClick: () => {
          close();
          void send({ cmd: "activate_tab", id });
        },
      };
    });
    return (
      <div ref={root}>
        <ContextMenu x={0} y={0} items={items} onClose={close} />
      </div>
    );
  }
  const extension = KIND === "extension" ? state.extensions.find((e) => e.id === ID) : undefined;
  const items = KIND === "copy" ? COPY_ITEMS : extension ? extensionMenu(extension, "Top Bar") : [];
  return (
    <div ref={root}>
      <ContextMenu x={0} y={0} items={items} onClose={close} />
    </div>
  );
}

/** The extensions panel as a window of its own: closes on Esc or when it loses the keyboard. */
function ExtensionsWindow({ state, onClose }: { state: UiState; onClose: () => void }) {
  useDismiss(onClose, { takeFocus: false });
  return <ExtensionsPanel state={state} onDone={onClose} />;
}

/** The spaces, to switch between (the strip's space button): the same list
 * the sidebar's footer menu has. */
function SpacesWindow({ state, onClose }: { state: UiState; onClose: () => void }) {
  useDismiss(onClose, { takeFocus: false });
  // The window closes before a pick acts: what it opens (the palette, a
  // dialog) takes the overlay's place, and closing after would close that.
  const picked = useRef(false);
  const items = spaceMenuItems(state, null).map((it): MenuItem =>
    "onClick" in it
      ? { ...it, onClick: () => { picked.current = true; onClose(); it.onClick(); } }
      : it,
  );
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  return <ContextMenu x={0} y={0} items={items} large label={t("sidebar.space_button.label", { space: space?.title ?? "" })} onClose={() => !picked.current && onClose()} />;
}

/** A strip tab's right-click menu: the sidebar row's (`tabMenu`). Renaming
 * happens in a row, which the strip has none of: that entry is left out. */
function TabMenuWindow({ state, id, onClose }: { state: UiState; id: string; onClose: () => void }) {
  useDismiss(onClose, { takeFocus: false });
  const picked = useRef(false);
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  const tab = space ? findTabInSpace(space, id) : null;
  if (!space || !tab) return null;
  const section = space.pinned.some(function has(n): boolean { return n.id === id || (n.kind === "folder" && n.children.some(has)); }) ? "pinned" : "today";
  const inSplit = new Set(state.splits.flatMap((s) => splitIds(s)));
  const ctx: RowContext = {
    state,
    spaceId: space.id,
    openMenu: () => {},
    renaming: null,
    setRenaming: () => {},
    newProfileFor: (tabId) => void send({ cmd: "open_palette", mode: "new_profile", tab: tabId }),
    splitAt: new Map(),
    inSplit,
    pickIcon: () => {},
  };
  // Closed before a pick acts: what it opens takes the overlay's place.
  const wrap = (items: MenuItem[]): MenuItem[] =>
    items
      .filter((it) => !("label" in it && it.label === t("common.rename")))
      .map((it): MenuItem => {
        if ("items" in it && it.items) return { ...it, items: wrap(it.items) };
        if ("onClick" in it) return { ...it, onClick: () => { picked.current = true; onClose(); it.onClick(); } };
        return it;
      });
  return <ContextMenu x={0} y={0} items={wrap(tabMenu(ctx, tab, section))} label={tab.title} onClose={() => !picked.current && onClose()} />;
}

/** The last capture where the layout has no sidebar (the tabs layouts):
 * the sidebar's toast, in a window below the top bar. `id` carries a
 * failure's error; a capture's picture is asked for. */
function CapturePopup({ onClose }: { onClose: () => void }) {
  const [event, setEvent] = useState<CaptureEvent | null>(ID ? { kind: "failed", error: ID } : null);
  useEffect(() => {
    if (ID) return;
    void send({ cmd: "capture_last" }).then((info) => (info ? setEvent({ kind: "ready", info: info as CaptureInfo }) : onClose()));
  }, [onClose]);
  if (!event) return null;
  return <CaptureToast initial={event} onDone={onClose} />;
}

/** The downloads, as a window of its own (the tabs layouts' toolbar). The
 * pushes do not reach a pop-up's window: it asks for the list itself. */
function DownloadsWindow({ onClose }: { onClose: () => void }) {
  useDismiss(onClose, { takeFocus: false });
  const [items, setItems] = useState<DownloadEntry[] | null>(null);
  useEffect(() => {
    void send({ cmd: "downloads" }).then((r) => setItems((r as { items?: DownloadEntry[] }).items ?? []));
  }, []);
  if (!items) return <div className="grid h-16 place-items-center text-[12px] text-[var(--muted)]">…</div>;
  return (
    <div className="dl-pop-list scroll">
      {items.length === 0 ? <p className="ext-panel-empty">{t("sidebar.downloads_button.empty")}</p> : <DownloadList items={items} inSidebar />}
    </div>
  );
}

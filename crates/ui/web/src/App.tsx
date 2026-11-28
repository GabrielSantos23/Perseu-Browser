import { dragWindowFromFloat, dragWindowFromSidebarSpace } from "./floatDrag";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArchiveView } from "./ArchiveView";
import { BookmarksView } from "./BookmarksView";
import { DownloadsView } from "./DownloadsView";
import { HistoryView } from "./HistoryView";
import { DownloadsButton } from "./DownloadsButton";
import { SidebarResizer } from "./SidebarResizer";
import { ContextMenu, SEPARATOR, type MenuItem } from "./ContextMenu";
import { Back, ChevronUp, Close, Dots, FoldIcon, Forward, MaskIcon, NewFolderIcon, Plus, PrivateIcon, Reload, Reset, SidebarIcon, SmartFolderIcon, SplitIcon, TabPlus, TrashIcon } from "./Icons";
import { AddressRow } from "./AddressRow";
import { CaptureToast } from "./CaptureToast";
import { record } from "./recorder";
import { MediaBar, type MediaEntry } from "./MediaBar";
import { ExtensionBar, PinnedExtensions } from "./PinnedExtensions";
import { DeviceTabRow, FavoriteLists, NodeList, RenameInput, SplitRow, TabRow, movedUnder, type RowContext } from "./Rows";
import { windowBackground } from "./backgrounds";
import { accentCss, applyAppearance, dockedSide, favoriteShows, keyLabel, lookOf, findTab, findTabInSpace, hostOf, onNotice, onOpenArchive, onOpenBookmarks, onOpenDownloads, onOpenHistory, onRecord, pageZoom, send, splitIds, subscribe, type LibraryView, type SidebarNode, type Space, type SidebarSide, type SplitNode, type UiState } from "./bridge";
import { IconPicker, SpaceIcon } from "./Glyphs";
import { dragging, endDrag, indexAfterTaking, movedIds } from "./dnd";
import { useSpaceSwipe } from "./useSpaceSwipe";
import { keysHint, keysLabel } from "./settings/shortcutKeys";
import { useSidebarShortcuts } from "./useSidebarShortcuts";
import { spaceMenuItems } from "./spaceMenu";
import { t } from "./i18n";
import { reportMediaDevices } from "./mediaDevices";

/**
 * `magnetite://ui/?float`: this page is the sidebar floating over the pages while
 * the docked one is hidden. It leaves when the pointer does (or on Esc).
 */
const FLOAT = new URLSearchParams(location.search).has("float");
// The sidebar's page only: this module loads with every page of the UI.
if (location.pathname === "/") {
  if (FLOAT) dragWindowFromFloat();
  dragWindowFromSidebarSpace();
}

/** Where "Send feedback" goes: the project's issues. */

/** The ids of every folder in `nodes`, nested ones too. */
function folderIds(nodes: SidebarNode[]): string[] {
  return nodes.flatMap((n) => (n.kind === "folder" ? [n.id, ...folderIds(n.children)] : []));
}

export function App() {
  const [state, setState] = useState<UiState | null>(null);
  const newProfileFor = useCallback((tabId: string) => send({ cmd: "open_palette", mode: "new_profile", tab: tabId }), []);
  // Direction the space list slides in from after a space change.
  const enter = useRef({ id: "", index: 0, x: 0 });
  const swipe = useSpaceSwipe(state?.active_space ?? "", useCallback((direction: 1 | -1) => send({ cmd: direction > 0 ? "next_space" : "prev_space" }), []));
  // A full-height view in place of the sidebar.
  const [panel, setPanel] = useState<LibraryView | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  // `above` and `large`: the sidebar's own menus (the space menu, a right click on empty space).
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; above?: boolean; large?: boolean; from?: string; label?: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  // The space whose title is being edited (it shows once that space is active).
  const [renamingSpace, setRenamingSpace] = useState<string | null>(null);
  // The glyph picker, for the space icon or a folder's (`onPick(null)`: default icon).
  const [iconPicker, setIconPicker] = useState<{ x: number; y: number; current?: string; onPick: (glyph: string | null) => void; allowDefault?: boolean } | null>(null);
  const pickIcon = useCallback<RowContext["pickIcon"]>((at, current, onPick, allowDefault) => setIconPicker({ ...at, current, onPick, allowDefault }), []);

  useEffect(() => subscribe(setState), []);
  const shownAt = useFloatLifecycle();
  useEffect(() => onOpenArchive(() => setPanel("archive")), []);
  useEffect(() => onOpenDownloads(() => setPanel("downloads")), []);
  useEffect(() => onOpenBookmarks(() => setPanel("bookmarks")), []);
  useEffect(() => onOpenHistory(() => setPanel("history")), []);
  useEffect(() => onRecord(() => void record()), []);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    // Three seconds from the last notice: the same text sent again stays its full time.
    let timer = 0;
    return onNotice((text) => {
      setNotice(text);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setNotice(null), 3000);
    });
  }, []);
  useEffect(() => {
    // The floating sidebar is a second view of the same state: no start-up.
    if (FLOAT) send({ cmd: "get_state" }).then((s) => window.__magnetite?.setState(s));
    else send({ cmd: "ready" });
  }, []);
  // For the order of cameras and microphones in Settings; the floating sidebar is the same window's.
  useEffect(() => (FLOAT ? undefined : reportMediaDevices()), []);
  useSidebarShortcuts(FLOAT, closePanel);
  // Text size and density of this page, set before it paints.
  const textScale = state?.settings.appearance.text_scale;
  const density = state?.settings.appearance.density;
  useLayoutEffect(() => {
    if (textScale !== undefined && density !== undefined) applyAppearance({ text_scale: textScale, density });
  }, [textScale, density]);

  const openMenu = useCallback((x: number, y: number, items: MenuItem[]) => setMenu({ x, y, items }), []);

  if (!state) return <div className="h-full" />;
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space) ?? state.sidebar.spaces[0]!;
  // The private space: only Today tabs, each in a profile of its own, and nothing of it is kept.
  const isPrivate = state.private_space === space.id;
  // Other devices' tabs show in the space they are open in there; one of a
  // space this device does not have shows in whichever space is in front.
  const deviceTabs = isPrivate ? [] : state.device_tabs.filter((t) =>
    t.space === space.id || !state.sidebar.spaces.some((s) => s.id === t.space));
  // In every space but the private one (a favorite runs in its own profile,
  // which is kept): one list of favorites per profile that has some for this
  // space. A favorite is for every space unless it names its spaces.
  const favoriteLists = isPrivate ? [] : state.sidebar.favorites
    .map((f) => ({ ...f, items: f.items.filter((t) => favoriteShows(state.sidebar, t, space.id)) }))
    .filter((f) => f.items.length > 0);
  const spaceIndex = state.sidebar.spaces.indexOf(space);
  if (enter.current.id !== space.id) {
    // From the side a swipe went to (also from the last space to the first), else by position.
    const step = swipe.direction ?? Math.sign(spaceIndex - enter.current.index);
    enter.current = { id: space.id, index: spaceIndex, x: enter.current.id ? step * 24 : 0 };
  }
  // Each split shows as one row, in place of the first of its pages that has a row in this space.
  const splitAt = new Map<string, SplitNode>();
  const inSplit = new Set<string>();
  for (const split of state.splits) {
    const ids = splitIds(split);
    for (const id of ids) inSplit.add(id);
    const owner = ids.find((id) => findTabInSpace(space, id) !== null);
    if (owner) splitAt.set(owner, split);
  }
  // The split on screen with no row here (pages of other spaces) shows above
  // Today. One of favorites only is a tile in their list.
  const isFavorite = (id: string) => favoriteLists.some((f) => f.items.some((t) => t.id === id));
  const looseSplit = state.split && !splitIds(state.split).some((id) => splitAt.has(id)) && !splitIds(state.split).every(isFavorite) ? state.split : null;
  const ctx: RowContext = { state, spaceId: space.id, openMenu, renaming, setRenaming, newProfileFor, splitAt, inSplit, pickIcon };
  const pickSpaceIcon = (x: number, y: number) =>
    pickIcon({ x, y }, space.icon, (g) => g && send({ cmd: "rename_space", id: space.id, icon: g }));
  const activeRt = state.active_tab ? state.runtime[state.active_tab] : undefined;
  // Back, forward and reload act on the page in front: the peek while one is open.
  const frontRt = state.peek ? state.peek.runtime : activeRt;
  const activeItem = state.active_tab ? findTab(state, state.active_tab) : null;
  // With the top bar on, the floating sidebar leaves the band and the address to it, as the docked one does.
  const topBar = state.settings.appearance.top_bar;
  const extensionBar = state.settings.appearance.extension_bar;
  const side = dockedSide(state.settings.appearance);
  const spaceVars = { ["--space" as string]: accentCss(space.accent), ["--space-soft" as string]: accentCss(space.accent, 0.14), ["--bg" as string]: state.chrome, ...windowBackground("sidebar", state.chrome, space.id, lookOf(state.settings.appearance, space.id), side, space.accent) };
  // Media in tabs, playing ones first (at most two rows).
  const media: MediaEntry[] = Object.entries(state.runtime)
    .flatMap(([id, rt]) => {
      // Also the tab in front: the controls stay while it plays.
      const tab = rt.media ? findTab(state, id) : null;
      return tab && rt.media ? [{ tab, rt, media: rt.media }] : [];
    })
    .sort((a, b) => Number(b.media.playing) - Number(a.media.playing))
    .slice(0, 2);

  // Shown over the library views too: "That file was moved or deleted" answers a click in Downloads.
  const noticeBox = notice && <div className="notice" role="status">{notice}</div>;
  // A library view leaves its top band empty: the window buttons lie over it, where the sidebar's own band has them.
  const library = (view: ReactNode) => (
    <div className="relative h-full" style={spaceVars}>
      {view}
      {noticeBox}
    </div>
  );
  if (panel === "archive") return library(<ArchiveView count={state.archive_count} onClose={closePanel} />);
  if (panel === "downloads") return library(<DownloadsView onClose={closePanel} />);
  if (panel === "history") return library(<HistoryView count={state.history_count} onClose={closePanel} />);
  if (panel === "bookmarks") return library(<BookmarksView state={state} onClose={closePanel} />);

  const dropToday = (index: number) => {
    const d = dragging();
    if (d?.kind === "tab") send({ cmd: "move_tab", id: d.id, space: space.id, section: "today", index: indexAfterTaking(space.today, movedIds(d), index), split: d.pair });
  };

  // Options for `target` (the active space unless right-clicked in the footer).
  // New folders and new profiles act on the active space, so those switch first.
  const spaceMenu = (x: number, y: number, target: Space = space) => {
    const there = (run: () => void) => () => {
      if (target.id !== space.id) send({ cmd: "switch_space", id: target.id });
      run();
    };
    if (target.id === state.private_space) {
      return openMenu(x, y, [
        { label: t("sidebar.space.hide_private"), onClick: () => send({ cmd: "hide_private_space" }) },
        { label: t("sidebar.space.close_private"), danger: true, onClick: () => send({ cmd: "close_private_space" }) },
      ]);
    }
    openMenu(x, y, [
      // Name, icon, colour and background; switches first, so the changes show.
      { label: t("sidebar.space_menu.settings"), onClick: there(() => send({ cmd: "space_dialog", id: target.id })) },
      { label: t("sidebar.space_menu.new_folder"), onClick: there(() => send({ cmd: "new_folder", title: "" })) },
      SEPARATOR,
      ...state.sidebar.profiles.map((p) => ({
        label: `${p.id === target.profile_id ? "● " : "○ "}${t("sidebar.profile.item", { name: p.name })}`,
        onClick: () => p.id !== target.profile_id && send({ cmd: "set_space_profile", id: target.id, profile: p.id }),
      })),
      { label: t("sidebar.space_menu.new_profile"), onClick: there(() => send({ cmd: "open_palette", mode: "new_profile" })) },
      ...(state.sidebar.spaces.length > 1
        ? [
            SEPARATOR,
            { label: t("sidebar.space_menu.delete"), confirm: t("sidebar.space_menu.delete_confirm"), danger: true, onClick: () => send({ cmd: "delete_space", id: target.id }) },
          ]
        : []),
    ]);
  };


  // The footer space button's menu: the spaces, then new windows and tabs,
  // then the library views and settings, then quitting.
  const spaceButtonMenu = (): MenuItem[] => spaceMenuItems(state, setPanel);

  // A right click on empty space in the lists: making things, tidying, the sidebar itself.
  const listMenu = (x: number, y: number) => {
    const folders = folderIds(space.pinned);
    setMenu({ x, y, large: true, label: t("sidebar.list_menu.label"), items: [
      { label: isPrivate ? t("sidebar.new_menu.private_tab") : t("common.new_tab"), icon: <TabPlus width={16} height={16} />, hint: keysLabel(state.keys.new_tab), onClick: () => send({ cmd: "open_palette", mode: "new" }) },
      { label: t("sidebar.list_menu.new_folder"), icon: <NewFolderIcon width={16} height={16} />, disabled: isPrivate, onClick: () => send({ cmd: "new_folder", title: "" }) },
      { label: t("sidebar.list_menu.smart_folder"), icon: <SmartFolderIcon width={16} height={16} />, disabled: isPrivate, onClick: () => send({ cmd: "smart_folder_dialog" }) },
      { label: t("sidebar.list_menu.split"), icon: <SplitIcon width={16} height={16} />, hint: keysLabel(state.keys.new_split), disabled: !activeItem, onClick: () => send({ cmd: "open_palette", mode: "split" }) },
      SEPARATOR,
      { label: t("sidebar.list_menu.clear"), icon: <TrashIcon width={16} height={16} />, danger: true, disabled: space.today.length === 0, confirm: t("sidebar.list_menu.clear_confirm"), onClick: () => send({ cmd: "archive_today" }) },
      { label: t("sidebar.list_menu.reopen"), icon: <Reset width={16} height={16} />, hint: keysLabel(state.keys.reopen_closed), disabled: state.archive_count === 0, onClick: () => send({ cmd: "reopen_closed" }) },
      SEPARATOR,
      { label: t("sidebar.list_menu.fold"), icon: <FoldIcon width={16} height={16} />, disabled: folders.length === 0, onClick: () => folders.forEach((id) => send({ cmd: "set_folder_open", id, open: false })) },
      { label: t("sidebar.list_menu.hide"), icon: <SidebarIcon width={16} height={16} />, hint: keysLabel(state.keys.toggle_sidebar), onClick: () => send({ cmd: "toggle_sidebar" }) },
    ] });
  };

  return (
    <div className="flex flex-col h-full" style={FLOAT ? { ...spaceVars, ...floatPin(state.settings.appearance.sidebar_width, side) } : spaceVars} ref={swipe.ref} data-float={FLOAT || undefined} data-side={side} key={FLOAT ? shownAt : undefined}>
      {!FLOAT && <SidebarResizer side={side} />}
      {/* With the top bar on, it holds the band and the address (TopBar.tsx), for the floating sidebar too. */}
      {!topBar && (<>
      {/* The sidebar's top band: sidebar toggle left, navigation right. Empty space drags the window. */}
      <div className="titlebar-drag hdr flex h-[42px] shrink-0 items-center gap-0.5 pl-2 pr-2">
        <button className="ib no-drag" onClick={() => send({ cmd: "toggle_sidebar" })} title={`${FLOAT ? t("sidebar.header.keep_open") : t("sidebar.header.hide")}${keysHint(state.keys, "toggle_sidebar")}`}><SidebarIcon /></button>
        {!extensionBar && <PinnedExtensions state={state} openMenu={openMenu} />}
        <span className="flex-1" />
        <button className="ib nav no-drag" disabled={!frontRt?.can_go_back} onClick={() => send({ cmd: "go_back" })} onAuxClick={(e) => e.button === 1 && send({ cmd: "open_history_tab", step: -1 })} title={`${t("common.back")} (${keyLabel("⌘[", "Alt+←")})`}><Back /></button>
        <button className="ib nav no-drag" disabled={!frontRt?.can_go_forward} onClick={() => send({ cmd: "go_forward" })} onAuxClick={(e) => e.button === 1 && send({ cmd: "open_history_tab", step: 1 })} title={`${t("sidebar.header.forward")} (${keyLabel("⌘]", "Alt+→")})`}><Forward /></button>
        <button className="ib no-drag" disabled={!activeItem && !state.peek} onClick={() => send({ cmd: "reload" })} onAuxClick={(e) => e.button === 1 && send({ cmd: "open_history_tab", step: 0 })} title={`${t("sidebar.header.reload")} (${keyLabel("⌘R")})`}><Reload /></button>
      </div>

      {/* Address field, or the peek pill in the same slot so nothing moves */}
      <div className="shrink-0 px-2">
        {state.peek ? (
          <div className="urlbar no-drag" data-peek>
            <span className="min-w-0 flex-1 truncate"><span className="text-[var(--muted)]">{t("sidebar.peek.label")} · </span>{state.peek.title || hostOf(state.peek.url)}</span>
            <button className="h-6 shrink-0 rounded-md bg-white/10 px-2 text-[12px] font-medium hover:bg-white/15" title={`${t("sidebar.peek.keep_as_tab")} (${keyLabel("⌘O")})`} onClick={() => send({ cmd: "peek_to_tab" })}>{t("sidebar.peek.keep")}</button>
            <button className="ib sm shrink-0" title={t("sidebar.peek.open_in_split")} aria-label={t("sidebar.peek.open_in_split")} onClick={() => send({ cmd: "peek_to_split" })}><SplitIcon width={14} height={14} /></button>
            <button className="ib sm shrink-0" title={`${t("common.close")} (Esc)`} onClick={() => send({ cmd: "close_peek" })}><Close width={14} height={14} /></button>
          </div>
        ) : (
          <AddressRow state={state} item={activeItem} rt={activeRt} onEdit={() => send({ cmd: "open_palette", mode: activeItem ? "navigate" : "new" })} openMenu={openMenu} />
        )}
      </div>
      {extensionBar && <ExtensionBar state={state} openMenu={openMenu} />}
      </>)}

      <FavoriteLists ctx={ctx} lists={favoriteLists} />

      {/* Lists */}
      <div key={space.id} className="scroll space-list flex-1 min-h-0 px-2 pb-2" style={{ ["--enter-x" as string]: `${enter.current.x}px`, ...(swipe.offset ? { transform: `translateX(${swipe.offset}px)`, transition: "none" } : {}) }} onContextMenu={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); listMenu(e.clientX, e.clientY); } }}>
        {isPrivate ? (
        <div className="space-title" onContextMenu={(e) => { e.preventDefault(); spaceMenu(e.clientX, e.clientY); }}>
          <span className="grid h-5 w-5 shrink-0 place-items-center" style={{ color: "var(--space)" }}><MaskIcon width={15} height={15} /></span>
          <span className="truncate">{space.title}</span>
          <button className="ib sm ml-auto" title={`${t("sidebar.space.hide_private")}${keysHint(state.keys, "hide_private_space")}`} aria-label={t("sidebar.space.hide_private")} onClick={() => send({ cmd: "hide_private_space" })}><PrivateIcon width={14} height={14} /></button>
          <button className="ib sm" title={`${t("sidebar.space.close_private")}${keysHint(state.keys, "close_private_space")}`} aria-label={t("sidebar.space.close_private")} onClick={() => send({ cmd: "close_private_space" })}><Close width={14} height={14} /></button>
        </div>
        ) : (
        <div className="space-title group" onContextMenu={(e) => { e.preventDefault(); spaceMenu(e.clientX, e.clientY); }} onDoubleClick={() => setRenamingSpace(space.id)}>
          <button className="grid h-5 w-5 shrink-0 place-items-center rounded-md" style={{ color: "var(--space)" }} title={t("sidebar.space.change_icon")} onClick={(e) => pickSpaceIcon(e.clientX, e.clientY)}><SpaceIcon space={space} size={15} /></button>
          {renamingSpace === space.id ? (
            <RenameInput value={space.title} onCommit={(title) => { send({ cmd: "rename_space", id: space.id, title }); setRenamingSpace(null); }} onCancel={() => setRenamingSpace(null)} />
          ) : (
            <span className="truncate">{space.title}</span>
          )}
          <button className="ib sm ml-auto opacity-0 group-hover:opacity-100" title={t("sidebar.space.options")} onClick={(e) => spaceMenu(e.clientX, e.clientY)}><Dots width={14} height={14} /></button>
        </div>
        )}

        {/* Pinned tabs and folders, then one divider, then Today. No labels: position says it. The private space has only Today. */}
        {!isPrivate && <div onDragOver={(e) => dragging() && e.preventDefault()} onDrop={(e) => { if ((e.target as HTMLElement).closest(".row")) return; e.preventDefault(); const d = dragging(); if (d?.kind === "tab") send({ cmd: "move_tab", id: d.id, space: space.id, section: "pinned", index: indexAfterTaking(space.pinned, movedIds(d), space.pinned.length), split: d.pair }); else if (d) send({ cmd: "move_folder", id: d.id, index: indexAfterTaking(space.pinned, movedIds(d), space.pinned.length) }); endDrag(); }}>
          <NodeList ctx={ctx} nodes={space.pinned} depth={0} />
        </div>}

        <div className="divider">
          <hr />
          {space.today.length > 0 && <button title={isPrivate ? t("sidebar.today.clear_private_title") : t("sidebar.today.clear_title")} onClick={(e) => !movedUnder(e) && send({ cmd: "archive_today" })}>{t("common.clear")}</button>}
        </div>

        <div
          className="min-h-[72px]"
          onDragOver={(e) => dragging()?.kind === "tab" && e.preventDefault()}
          onDrop={(e) => { if ((e.target as HTMLElement).closest(".row")) return; e.preventDefault(); dropToday(space.today.length); endDrag(); }}
        >
          <button className="row newtab w-full" onClick={() => send({ cmd: "open_palette", mode: "new" })} title={`${isPrivate ? t("sidebar.today.new_private_tab_title") : t("sidebar.today.new_tab_title")}${keysHint(state.keys, "new_tab")}`}>
            <span className="icon-slot"><Plus width={15} height={15} /></span>
            <span className="title text-left">{isPrivate ? t("sidebar.today.new_private_tab") : t("common.new_tab")}</span>
          </button>
          {looseSplit && <SplitRow ctx={ctx} split={looseSplit} />}
          {space.today.map((t, i) => (
            <TabRow key={t.id} ctx={ctx} tab={t} section="today" index={i} onDropAt={dropToday} />
          ))}
          {deviceTabs.map((t) => <DeviceTabRow key={t.id} tab={t} />)}
        </div>
      </div>

      <CaptureToast />
      {noticeBox}

      {/* Media controls sit on the footer. */}
      {media.length > 0 && <MediaBar entries={media} />}

      {/* Footer: downloads left, the active space centred (a click opens the space menu); an empty slot on the right keeps it centred. */}
      <div className="flex h-12 shrink-0 items-center gap-1 px-2">
        <DownloadsButton keys={state.keys} />
        <button
          className="space-btn"
          aria-label={t("sidebar.space_button.label", { space: space.title })}
          aria-haspopup="menu"
          aria-expanded={menu?.from === "space-button"}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const zoom = pageZoom();
            setMenu({ x: (r.left + r.width / 2 - 124) * zoom, y: (r.top - 6) * zoom, items: spaceButtonMenu(), above: true, large: true, from: "space-button", label: t("sidebar.space_button.label", { space: space.title }) });
          }}
          onContextMenu={(e) => { e.preventDefault(); spaceMenu(e.clientX, e.clientY); }}
        >
          {isPrivate ? <MaskIcon width={16} height={16} /> : <SpaceIcon space={space} size={16} />}
          <span>{space.title}</span>
          <ChevronUp width={14} height={14} />
        </button>
        <span className="w-8 shrink-0" aria-hidden />
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} above={menu.above} large={menu.large} label={menu.label} onClose={() => setMenu(null)} takeFocus />}
      {iconPicker && (
        <IconPicker
          at={iconPicker}
          current={iconPicker.current}
          allowDefault={iconPicker.allowDefault}
          onPick={(g) => { iconPicker.onPick(g); setIconPicker(null); }}
          onClose={() => setIconPicker(null)}
        />
      )}
    </div>
  );
}

/**
 * The floating sidebar at its full width, against the side away from its
 * window edge: its window grows from that edge as it slides out
 * (floatbar.rs), and the content moves with the growing edge.
 */
function floatPin(width: number, side: SidebarSide): CSSProperties {
  return { position: "absolute", top: 0, bottom: 0, width: width / pageZoom(), [side === "left" ? "right" : "left"]: 0 };
}

/**
 * Floating sidebar only: hide shortly after the pointer leaves (it may come
 * right back), and report each appearance so the slide-in plays again.
 */
function useFloatLifecycle(): number {
  const [shownAt, setShownAt] = useState(0);
  useEffect(() => {
    if (!FLOAT) return;
    let timer: number | undefined;
    const root = document.documentElement;
    const enter = () => window.clearTimeout(timer);
    // One timer at most: a second leave without an enter must not leave one behind that hides the sidebar under the pointer.
    const leave = () => {
      enter();
      timer = window.setTimeout(() => send({ cmd: "float_sidebar", show: false }), 280);
    };
    const visible = () => document.visibilityState === "visible" && setShownAt(Date.now());
    root.addEventListener("mouseleave", leave);
    root.addEventListener("mouseenter", enter);
    document.addEventListener("visibilitychange", visible);
    return () => {
      root.removeEventListener("mouseleave", leave);
      root.removeEventListener("mouseenter", enter);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return shownAt;
}

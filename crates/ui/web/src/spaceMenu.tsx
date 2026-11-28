// The space button's menu: the spaces, then new windows and tabs, then the
// library views and settings, then quitting. The sidebar's footer button and
// the top bar's space button (TopBarPopup) open the same one.
import { SEPARATOR, type MenuItem } from "./ContextMenu";
import { SpaceIcon } from "./Glyphs";
import { Archive, BookmarkIcon, ChatIcon, DownloadIcon, HistoryIcon, MaskIcon, PenIcon, PowerIcon, PuzzleIcon, SettingsIcon, SpacePlus, TabPlus, WindowIcon } from "./Icons";
import { send, type LibraryView, type UiState } from "./bridge";
import { t } from "./i18n";
import { keysLabel } from "./settings/shortcutKeys";

export const FEEDBACK_URL = "https://github.com/magnetite-browser/magnetite/issues";

/** `library` opens history, bookmarks, downloads or the archive in the
 * sidebar; without a sidebar (the tabs layouts) the downloads open as a
 * page and the views that only the sidebar holds are left out. */
export function spaceMenuItems(state: UiState, library: ((view: LibraryView) => void) | null): MenuItem[] {
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space) ?? state.sidebar.spaces[0];
  const isPrivate = !!space && state.private_space === space.id;
  return [
    { heading: t("sidebar.space_menu.spaces") },
    ...state.sidebar.spaces
      .filter((s) => s.id !== state.private_space)
      .map((s): MenuItem => ({
        label: s.title,
        icon: <SpaceIcon space={s} size={16} />,
        hint: keysLabel(state.space_keys[s.id]),
        active: s.id === space?.id,
        onClick: () => s.id !== space?.id && send({ cmd: "switch_space", id: s.id }),
      })),
    ...(state.private_space ? [{ label: t("sidebar.new_menu.private_space"), icon: <MaskIcon width={16} height={16} />, active: isPrivate, onClick: () => send({ cmd: "open_private_space" }) }] : []),
    ...(isPrivate || !space ? [] : [{ label: t("sidebar.space_menu.edit"), icon: <PenIcon width={16} height={16} />, onClick: () => send({ cmd: "space_dialog", id: space.id }) }]),
    { label: t("sidebar.space_menu.new_space"), icon: <SpacePlus width={16} height={16} />, hint: keysLabel(state.keys.new_space), onClick: () => send({ cmd: "open_palette", mode: "new_space" }) },
    SEPARATOR,
    { label: t("common.new_tab"), icon: <TabPlus width={16} height={16} />, hint: keysLabel(state.keys.new_tab), onClick: () => send({ cmd: "open_palette", mode: "new" }) },
    { label: t("sidebar.space_menu.new_window"), icon: <WindowIcon width={16} height={16} />, hint: keysLabel(state.keys.new_window), onClick: () => send({ cmd: "shortcut", shortcut: "new_window" }) },
    ...(state.private_space ? [] : [{ label: t("sidebar.space_menu.private_space"), icon: <MaskIcon width={16} height={16} />, hint: keysLabel(state.keys.private_space), onClick: () => send({ cmd: "open_private_space" }) }]),
    SEPARATOR,
    ...(library
      ? [
          { label: t("sidebar.space_menu.history"), icon: <HistoryIcon width={16} height={16} />, hint: keysLabel(state.keys.history), onClick: () => library("history") },
          { label: t("sidebar.space_menu.bookmarks"), icon: <BookmarkIcon width={16} height={16} />, onClick: () => library("bookmarks") },
        ]
      : []),
    { label: t("sidebar.space_menu.downloads"), icon: <DownloadIcon width={16} height={16} />, hint: keysLabel(state.keys.downloads), onClick: () => (library ? library("downloads") : send({ cmd: "new_tab", url: "magnetite://ui/downloads" })) },
    ...(library ? [{ label: t("sidebar.space_menu.archive"), icon: <Archive width={16} height={16} />, onClick: () => library("archive") }] : []),
    { label: t("sidebar.space_menu.extensions"), icon: <PuzzleIcon width={16} height={16} />, onClick: () => send({ cmd: "new_tab", url: "magnetite://ui/settings#extensions" }) },
    { label: t("common.settings"), icon: <SettingsIcon width={16} height={16} />, hint: keysLabel(state.keys.settings), onClick: () => send({ cmd: "new_tab", url: "magnetite://ui/settings" }) },
    { label: t("sidebar.space_menu.feedback"), icon: <ChatIcon width={16} height={16} />, onClick: () => send({ cmd: "new_tab", url: FEEDBACK_URL }) },
    SEPARATOR,
    { label: t("sidebar.space_menu.quit"), icon: <PowerIcon width={16} height={16} />, danger: true, onClick: () => send({ cmd: "quit" }) },
  ];
}

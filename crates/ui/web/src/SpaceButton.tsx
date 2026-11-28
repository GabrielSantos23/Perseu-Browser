// The space button at the left of the top strip (Settings → Appearance →
// "Tabs on top", and the compact bar): the space in front, its icon and its
// name. A click opens the sidebar footer button's menu below the bar
// (`TopBarPopup`, `spaceMenuItems`): the spaces, new tabs and windows, the
// downloads, extensions, settings and quitting.
import { ChevronDown } from "./Icons";
import { MaskIcon } from "./Icons";
import { SpaceIcon } from "./Glyphs";
import { send, type UiState } from "./bridge";
import { t } from "./i18n";

export function SpaceButton({ state }: { state: UiState }) {
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  const open = (ev: React.MouseEvent) => {
    const r = ev.currentTarget.getBoundingClientRect();
    // A first guess: the window fits the menu once it shows (`palette_resize`).
    const rows = state.sidebar.spaces.length + 13;
    send({
      cmd: "top_bar_popup",
      popup: "spaces",
      x: Math.round(r.left),
      y: Math.round(r.bottom + 4),
      width: 260,
      height: 8 + rows * 32 + 3 * 9,
    });
  };
  return (
    <button
      className="space-btn no-drag"
      onClick={open}
      title={t("sidebar.space_menu.spaces")}
      aria-label={t("sidebar.space_menu.spaces")}
      aria-haspopup="menu"
    >
      <SpaceIcon space={space ?? { title: "" }} size={14} />
      <span className="title truncate">{space?.title ?? ""}</span>
      <ChevronDown width={12} height={12} />
      {state.private_space && state.active_space === state.private_space && <MaskIcon width={13} height={13} />}
    </button>
  );
}

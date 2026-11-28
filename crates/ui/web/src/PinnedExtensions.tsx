// Pinned extensions in the sidebar's top row, or in the top bar. A click
// opens the extension (its popup) for the page in front; right-click offers
// its options and taking it out of the sidebar or the top bar. In the top
// bar a button after the icons lists the extensions without one. All
// extensions are in the menu bar too.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { type MenuItem } from "./ContextMenu";
import { ExternalIcon, Pin, PuzzleIcon, SettingsIcon } from "./Icons";
import { useDismiss } from "./dismiss";
import { extensionIcon, send, type ExtensionInfo, type UiState } from "./bridge";
import { t } from "./i18n";

/** Longest wait for a popup before the button takes clicks again (CEF holds
 * each popup for 2 s, see docs/development/upstream.md). */
const OPENING_MS = 5000;

/** Room per icon in the top row (button plus gap), in points. */
export const SLOT = 30;
/** What the rest of the sidebar's row takes: the traffic lights (macOS; elsewhere the left padding), sidebar toggle, back and forward (narrow there, `.hdr .nav`), reload, the gaps around the empty stretch and the right padding. */
const RESERVED = 8 + 28 + 2 * 22 + 30 + 10;

type OpenMenu = (x: number, y: number, items: MenuItem[]) => void;

/** The installed extensions that are pinned, in the order they were pinned. */
function pinnedOf(state: UiState): ExtensionInfo[] {
  const installed = new Map(state.extensions.map((e) => [e.id, e]));
  return state.pinned_extensions.flatMap((id) => installed.get(id) ?? []);
}

/**
 * As many pinned icons as fit.
 * `room`: in the top bar, how many places it has. There the icons end in a
 * button that lists the extensions without one (pinned ones that do not
 * fit, then the unpinned) and takes one of the places, and menus open as
 * windows below the bar. The sidebar works its room out from its width and
 * shows pinned icons only; the rest stay in the menu bar's Extensions menu.
 */
export function PinnedExtensions({ state, openMenu, room }: { state: UiState; openMenu: OpenMenu; room?: number }) {
  const pinned = pinnedOf(state);
  if (room === undefined) {
    // The row grows with the text size, the sidebar's width in points does not.
    const { sidebar_width, text_scale } = state.settings.appearance;
    const fit = Math.max(0, Math.floor((sidebar_width / (text_scale / 100) - RESERVED) / SLOT));
    return pinned.slice(0, fit).map((e) => <ExtensionButton key={e.id} extension={e} openMenu={openMenu} popups={false} />);
  }
  // The button after the icons lists every extension (`ExtensionsPanel`) and takes one of the places.
  if (state.extensions.length === 0 || room === 0) return null;
  const shown = pinned.slice(0, room - 1);
  return (
    <>
      {shown.map((e) => (
        <ExtensionButton key={e.id} extension={e} openMenu={openMenu} popups />
      ))}
      <MoreButton count={state.extensions.length} />
    </>
  );
}

/**
 * The extension bar (Settings → Appearance), a row below the sidebar's
 * address: the pinned extensions that fit in one line, then a button at the
 * right edge that lists the rest (pinned ones that do not fit, then the
 * unpinned) and opens Settings → Extensions. Nothing shows while no
 * extension is installed.
 */
export function ExtensionBar({ state, openMenu }: { state: UiState; openMenu: OpenMenu }) {
  if (state.extensions.length === 0) return null;
  const pinned = pinnedOf(state);
  // The row's padding (8 each side) and the button come off the width.
  const { sidebar_width, text_scale } = state.settings.appearance;
  const fit = Math.max(0, Math.floor((sidebar_width / (text_scale / 100) - 16 - 28) / SLOT));
  const [open, setOpen] = useState(false);
  return (
    <div className="relative flex shrink-0 items-center gap-0.5 px-2 pt-1">
      {pinned.slice(0, fit).map((e) => (
        <ExtensionButton key={e.id} extension={e} openMenu={openMenu} popups={false} />
      ))}
      <span className="flex-1" />
      <button
        className="ib no-drag"
        title={t("sidebar.extensions.title")}
        aria-label={t("sidebar.extensions.title")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onMouseDown={(ev) => open && ev.stopPropagation()}
        onClick={() => setOpen((o) => !o)}
      >
        <PuzzleIcon />
      </button>
      {open && (
        <ExtensionsPopover onClose={() => setOpen(false)}>
          <ExtensionsPanel state={state} onDone={() => setOpen(false)} />
        </ExtensionsPopover>
      )}
    </div>
  );
}

/** The panel in the sidebar, below the extension bar: closes on Esc, a click outside or when the sidebar loses the keyboard. */
function ExtensionsPopover({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useDismiss(onClose);
  useEffect(() => {
    box.current?.focus();
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [onClose]);
  return <div ref={box} className="ext-pop no-drag" tabIndex={-1}>{children}</div>;
}

/** The Chrome Web Store, where extensions come from. */
const STORE = "https://chromewebstore.google.com/";

/**
 * Every extension of the page's profile: a click on one opens it, its pin
 * puts it beside the address or takes it away; the gear opens Settings ->
 * Extensions, the last row the Chrome Web Store. `onDone`: after a pick.
 */
export function ExtensionsPanel({ state, onDone }: { state: UiState; onDone: () => void }) {
  const pinned = new Set(state.pinned_extensions);
  return (
    <div className="ext-panel" role="dialog" aria-label={t("sidebar.extensions.title")}>
      <div className="ext-panel-head">
        <h2>{t("sidebar.extensions.title")}</h2>
        <button
          className="ib"
          title={t("sidebar.extensions.manage")}
          aria-label={t("sidebar.extensions.manage")}
          onClick={() => {
            onDone();
            void send({ cmd: "new_tab", url: "magnetite://ui/settings#extensions" });
          }}
        >
          <SettingsIcon />
        </button>
      </div>
      {state.extensions.length === 0 && <p className="ext-panel-empty">{t("sidebar.extensions.empty")}</p>}
      {state.extensions.map((e) => {
        const on = pinned.has(e.id);
        const pinLabel = on ? t("sidebar.extensions.unpin", { name: e.name }) : t("sidebar.extensions.pin", { name: e.name });
        return (
          <div key={e.id} className="ext-panel-row">
            <button
              className="ext-panel-open"
              title={e.name}
              onClick={() => {
                onDone();
                void send({ cmd: "open_extension", id: e.id });
              }}
            >
              <ExtensionIcon extension={e} />
              <span>{e.name}</span>
            </button>
            <button className="ib ext-panel-pin" data-on={on || undefined} aria-pressed={on} title={pinLabel} aria-label={pinLabel} onClick={() => void send({ cmd: "pin_extension", id: e.id, pinned: !on })}>
              <Pin width={15} height={15} />
            </button>
          </div>
        );
      })}
      <button
        className="ext-panel-store"
        onClick={() => {
          onDone();
          void send({ cmd: "new_tab", url: STORE });
        }}
      >
        <span>{t("sidebar.extensions.store")}</span>
        <ExternalIcon width={14} height={14} />
      </button>
    </div>
  );
}

/** The top bar's button after the icons: every extension, in a window below the bar. */
function MoreButton({ count }: { count: number }) {
  return (
    <button
      className="ib no-drag"
      title={t("sidebar.extensions.title")}
      aria-label={t("sidebar.extensions.title")}
      aria-haspopup="dialog"
      onClick={(ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        // A first guess: the window then fits the panel (`TopBarPopup`).
        send({ cmd: "top_bar_popup", popup: "extensions", x: Math.round(r.right - 280), y: Math.round(r.bottom + 4), width: 280, height: 44 + count * 36 + 48 });
      }}
    >
      <PuzzleIcon />
    </button>
  );
}

/** An extension's icon, or its first letter if it has none that loads. */
function ExtensionIcon({ extension: e }: { extension: ExtensionInfo }) {
  const [broken, setBroken] = useState(false);
  return broken ? (
    <span className="grid w-4 shrink-0 place-items-center text-[12px] font-semibold">{e.name.slice(0, 1).toUpperCase()}</span>
  ) : (
    <img className="shrink-0" src={extensionIcon(e.id)} alt="" width={16} height={16} draggable={false} onError={() => setBroken(true)} />
  );
}

/** The items of extension `e`'s menu; `place` is where its icon sits. */
export function extensionMenu(e: ExtensionInfo, place: "Sidebar" | "Top Bar"): MenuItem[] {
  return [
    ...(e.options_url ? [{ label: t("sidebar.extensions.options"), onClick: () => send({ cmd: "extension_options", id: e.id }) }] : []),
    { label: place === "Top Bar" ? t("sidebar.extensions.remove_from_top_bar") : t("sidebar.extensions.remove_from_sidebar"), onClick: () => send({ cmd: "pin_extension", id: e.id, pinned: false }) },
  ];
}

function ExtensionButton({ extension: e, openMenu, popups }: { extension: ExtensionInfo; openMenu: OpenMenu; popups: boolean }) {
  // While the popup loads, another click would cancel it: ignore clicks until
  // the popup takes the keyboard (the sidebar loses focus) or OPENING_MS pass.
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!opening) return;
    const done = () => setOpening(false);
    const timer = setTimeout(done, OPENING_MS);
    window.addEventListener("blur", done);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", done);
    };
  }, [opening]);
  const menu = (x: number, y: number) => {
    const items = extensionMenu(e, popups ? "Top Bar" : "Sidebar");
    if (popups) send({ cmd: "top_bar_popup", popup: "extension", id: e.id, x, y, width: 208, height: 8 + items.length * 28 });
    else openMenu(x, y, items);
  };
  return (
    <button
      className="ib no-drag ext-btn"
      data-opening={opening || undefined}
      title={e.name}
      aria-label={e.name}
      // No focus on click: the popup takes it, and handing it back would ring the button.
      onMouseDown={(ev) => ev.preventDefault()}
      onClick={() => {
        if (opening) return;
        setOpening(true);
        send({ cmd: "open_extension", id: e.id });
      }}
      onContextMenu={(ev) => {
        ev.preventDefault();
        menu(ev.clientX, ev.clientY);
      }}
    >
      <ExtensionIcon extension={e} />
    </button>
  );
}

// The compact bar's address: the page's favicon and its address as a way in
// — the site, then the parts of the path (`youtube.com / watch`), the
// bookmark button at its end. Hovering it shows the address in full and the
// row with the page's title and the actions below (`top_bar_expand`); a
// click edits in the command palette, as the address does everywhere.
import { Favicon } from "./Favicon";
import { BookmarkButton } from "./BookmarkButton";
import { keysHint } from "./settings/shortcutKeys";
import { hostOf, type TabItem, type TabRuntime, type UiState } from "./bridge";
import { t } from "./i18n";

/** The way in, as the address shows it: the decoded parts of the path of an
 * http(s) address, without what every address has. */
function pathSegments(url: string): string[] {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return [];
    return u.pathname
      .split("/")
      .filter(Boolean)
      .map((s) => decodeURIComponent(s));
  } catch {
    return [];
  }
}

export function CompactAddress({ state, item, rt, onEdit, onHover }: {
  state: UiState;
  item: TabItem | null;
  rt: TabRuntime | undefined;
  onEdit: () => void;
  onHover: (on: boolean) => void;
}) {
  if (!item) {
    return (
      <div className="compact-addr no-drag" data-empty onMouseEnter={() => onHover(true)}>
        <button type="button" className="addr-text no-drag" onClick={onEdit}>
          <span data-empty>{t("page.address.empty")}</span>
        </button>
      </div>
    );
  }
  const segments = pathSegments(item.url);
  return (
    <div className="compact-addr no-drag" onMouseEnter={() => onHover(true)}>
      <Favicon url={item.url} src={rt?.favicon} loading={rt?.loading} />
      <button
        type="button"
        className="addr-text no-drag"
        onClick={onEdit}
        title={item.url}
        aria-label={t("page.address.label", { url: item.url, keys: keysHint(state.keys, "focus_address") })}
      >
        <span className="ca-host">{hostOf(item.url)}</span>
        {segments.map((segment, i) => (
          <span key={i} className="ca-seg">
            <span className="ca-sep">/</span>
            <span className="truncate">{segment}</span>
          </span>
        ))}
      </button>
      <BookmarkButton state={state} item={item} className="ib sm no-drag" size={15} />
    </div>
  );
}

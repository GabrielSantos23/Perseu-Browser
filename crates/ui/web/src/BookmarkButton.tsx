// The top bar's bookmark button: the page in front in the active space's
// bookmarks, or not. Filled while it is; a click saves it, or removes it
// again. The tabs layouts have no sidebar to show the "saved" notice, so the
// button itself is the answer.
import { BookmarkIcon, BookmarkSaved } from "./Icons";
import { send, type Id, type SidebarNode, type TabItem, type UiState } from "./bridge";
import { t } from "./i18n";

/** The bookmark in `nodes` (folders included) for `url`. */
function bookmarkFor(nodes: SidebarNode[] | undefined, url: string): Id | null {
  for (const n of nodes ?? []) {
    if (n.kind === "tab" && n.url === url) return n.id;
    if (n.kind === "folder") {
      const found = bookmarkFor(n.children, url);
      if (found) return found;
    }
  }
  return null;
}

export function BookmarkButton({ state, item, className = "ib no-drag", size = 16 }: { state: UiState; item: TabItem | null; className?: string; size?: number }) {
  const space = state.sidebar.spaces.find((s) => s.id === state.active_space);
  const saved = item ? bookmarkFor(space?.bookmarks, item.url) : null;
  const label = saved ? t("library.bookmarks.remove") : t("page.site_panel.tools.bookmark");
  return (
    <button
      type="button"
      className={className}
      disabled={!item || state.private_space === state.active_space}
      title={label}
      aria-label={label}
      aria-pressed={!!saved}
      onClick={() => {
        if (saved) void send({ cmd: "remove_bookmark", id: saved });
        else if (item) void send({ cmd: "add_bookmark", id: item.id });
      }}
    >
      {saved ? <BookmarkSaved width={size} height={size} style={{ color: "var(--space)" }} /> : <BookmarkIcon width={size} height={size} />}
    </button>
  );
}

// The footer's left button: downloads. A ring shows the progress while
// something downloads; a click opens the list in a panel above the button,
// with the page of all downloads at its foot. Bookmarks, history, the archive
// and settings are in the space menu (App.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { DownloadIcon } from "./Icons";
import { onDownloads, send, type DownloadEntry } from "./bridge";
import { CLEAR_TITLE, DownloadList } from "./DownloadsView";
import { useDismiss } from "./dismiss";
import { keysLabel, type ShortcutKeys } from "./settings/shortcutKeys";
import { t } from "./i18n";

/** Magnetite's own page with the whole list (`DownloadsPage.tsx`). */
const ALL_DOWNLOADS = "magnetite://ui/downloads";

export function DownloadsButton({ keys }: { keys: ShortcutKeys }) {
  const [items, setItems] = useState<DownloadEntry[]>([]);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Closed from the keyboard (focus was in the panel), focus goes back to the button.
  const close = useCallback(() => {
    if (document.querySelector(".downloads-pop")?.contains(document.activeElement)) button.current?.focus();
    setOpen(false);
  }, []);
  useEffect(() => onDownloads(setItems), []);
  const running = items.filter((d) => d.status === "in_progress");
  const sized = running.filter((d) => d.total);
  const total = sized.reduce((n, d) => n + (d.total ?? 0), 0);
  // Several downloads: one ring for all of them; unknown sizes spin.
  const share = sized.length === running.length && total > 0 ? sized.reduce((n, d) => n + d.received, 0) / total : null;
  const busy = running.length > 0;
  const label = !busy ? t("sidebar.downloads_button.label") : running.length === 1 ? t("sidebar.library_button.downloading", { name: running[0]!.name }) : t("sidebar.library_button.downloading_files", { count: running.length });
  return (
    <div className="library">
      <button
        ref={button}
        className="ib lg"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-open={open || undefined}
        // A click on the open button closes the panel itself; not a click outside.
        onMouseDown={(e) => open && e.stopPropagation()}
        onClick={() => setOpen((o) => !o)}
      >
        <DownloadIcon width={18} height={18} />
        {busy && (
          <svg className="download-ring" data-spin={share === null || undefined} viewBox="0 0 32 32" aria-hidden>
            <circle cx="16" cy="16" r="14" pathLength={100} strokeDasharray={`${share === null ? 25 : Math.max(3, share * 100)} 100`} />
          </svg>
        )}
      </button>
      {open && <DownloadsPanel items={items} keys={keys} onClose={close} />}
    </div>
  );
}

/** The list above the button: closes on Esc, a click outside or when the sidebar loses the keyboard. */
function DownloadsPanel({ items, keys, onClose }: { items: DownloadEntry[]; keys: ShortcutKeys; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useDismiss(onClose);
  useEffect(() => {
    box.current?.focus();
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [onClose]);
  const clearable = items.some((d) => d.status !== "in_progress");
  const keysHint = keysLabel(keys.downloads);
  return (
    <div ref={box} className="downloads-pop no-drag" role="dialog" aria-label={t("sidebar.downloads_button.label")} tabIndex={-1}>
      <div className="downloads-pop-head">
        <h2>{t("sidebar.downloads_button.label")}</h2>
        {clearable && (
          <button className="downloads-pop-clear" title={CLEAR_TITLE} onClick={() => send({ cmd: "clear_downloads" })}>
            {t("common.clear")}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <div className="downloads-pop-empty">
          <span className="downloads-pop-empty-icon"><DownloadIcon width={16} height={16} /></span>
          {t("sidebar.downloads_button.empty")}
        </div>
      ) : (
        <div className="scroll downloads-pop-list">
          <DownloadList items={items} inSidebar />
        </div>
      )}
      <button
        className="downloads-pop-all"
        title={t("library.downloads.all_title")}
        onClick={() => {
          onClose();
          void send({ cmd: "new_tab", url: ALL_DOWNLOADS });
        }}
      >
        <span>{t("sidebar.downloads_button.all")}</span>
        {keysHint && <kbd>{keysHint}</kbd>}
      </button>
    </div>
  );
}

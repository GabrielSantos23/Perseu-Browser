// A tab's preview (magnetite://ui/preview): the page's picture, title and
// site, in a window beside the sidebar while the pointer rests on its row
// (Rows.tsx). It takes no keyboard and goes when the pointer leaves the row.
import { useEffect, useState } from "react";
import { hostOf, send } from "./bridge";

interface Preview {
  title?: string;
  url?: string;
  /** The tab's last picture from when it was in front; none: never pictured. */
  image?: string | null;
}

export function TabPreview() {
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    document.documentElement.dataset.window = "";
    void send({ cmd: "tab_preview_data" }).then((r) => setPreview(r as Preview));
  }, []);
  if (!preview?.url) return null;
  return (
    <div className="tab-preview">
      {preview.image && <img src={preview.image} alt="" />}
      <div className="tab-preview-text">
        <div className="tab-preview-title">{preview.title || hostOf(preview.url)}</div>
        <div className="tab-preview-host">{preview.url.startsWith("magnetite://") ? "Magnetite" : hostOf(preview.url)}</div>
      </div>
    </div>
  );
}

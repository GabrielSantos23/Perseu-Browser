// The cover over a page while it loads again (magnetite://ui/loading?tab=…):
// the tab's last picture, blurred under a fine dot pattern with a slow sweep
// of light. Once the page is done drawing, the app hands over its picture as
// it is now: the cover fades from the blur into it, sharp, and then goes,
// leaving the page itself, which looks the same (`tab_shots.rs`).
import { useEffect, useState } from "react";
import { send } from "./bridge";
import { t } from "./i18n";

const TAB = new URLSearchParams(location.search).get("tab") ?? "";
/** How often the cover asks whether the page is done. */
const POLL_MS = 120;

export function Loading() {
  const [image, setImage] = useState<string | null>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  useEffect(() => {
    document.documentElement.dataset.window = "";
    void send({ cmd: "tab_shot", id: TAB }).then((r) => setImage((r as { image?: string | null }).image ?? null));
    const timer = window.setInterval(() => {
      void send({ cmd: "cover_state" }).then((r) => {
        const sharp = (r as { reveal?: string | null }).reveal;
        if (sharp) {
          window.clearInterval(timer);
          setReveal(sharp);
        }
      });
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="loading-cover" data-reveal={reveal ? true : undefined} role="status" aria-label={t("common.loading")}>
      {image && <img className="loading-old" src={image} alt="" />}
      <span className="loading-dots" aria-hidden />
      <span className="loading-sweep" aria-hidden />
      {reveal && (
        // Reduced motion has no fade: the cover goes as soon as the picture is in.
        <img className="loading-new" src={reveal} alt="" onLoad={(e) => matchMedia("(prefers-reduced-motion: reduce)").matches && e.currentTarget.dispatchEvent(new AnimationEvent("animationend", { bubbles: true }))} onAnimationEnd={() => void send({ cmd: "cover_done" })} />
      )}
    </div>
  );
}

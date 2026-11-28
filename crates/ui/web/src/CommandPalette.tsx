// The command palette page (magnetite://ui/command?mode=…&side=…&tab=…), shown
// in a floating window centred over the page area. Every command-bar prompt
// opens here. The window follows this page's height; Esc, a pick, or a click
// anywhere else closes it.
import { useEffect, useRef, useState } from "react";
import { CommandBar } from "./CommandBar";
import { SpacePicker } from "./SpacePicker";
import { PALETTE_MODES, accentCss, applyAppearance, send, type UiState } from "./bridge";
import { t } from "./i18n";

/** The window's corner radius, in points (`overlay::PALETTE_RADIUS`). */
const PALETTE_RADIUS = 18;

export function CommandPalette() {
  const params = new URLSearchParams(location.search);
  const mode = PALETTE_MODES.find((m) => m === params.get("mode")) ?? "new";
  const side = (["left", "right", "top", "bottom"] as const).find((s) => s === params.get("side"));
  // The favorite a new profile is for (`new_profile`); none means the active space.
  const profileFor = params.get("tab");
  const [state, setState] = useState<UiState | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Laid over the top bar's address (`top_bar_palette`): its input row
    // takes that row's height.
    if (params.has("inbar")) document.documentElement.dataset.inbar = "";
    document.title = t("commandBar.window_title");
    send({ cmd: "get_state" }).then((s) => {
      // Text size and density as saved, set before the bar shows.
      if (s.settings) applyAppearance(s.settings.appearance);
      setState(s);
    });
  }, []);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const report = () => {
      send({ cmd: "palette_resize", height: Math.ceil(el.getBoundingClientRect().height) });
      // Only the bar shows, and the providers' dropdown while it is open,
      // not the room the window keeps for it; rounded as the menus are.
      const px = window.devicePixelRatio;
      const shape = (r: DOMRect, radius: number): [number, number, number, number, number] =>
        [Math.round(r.left * px), Math.round(r.top * px), Math.round(r.width * px), Math.round(r.height * px), Math.round(radius * px)];
      const dropdown = el.querySelector(".provider-menu");
      const row = el.querySelector(".cmdbar-input-row");
      const shapes = dropdown && row
        ? [shape(row.getBoundingClientRect(), PALETTE_RADIUS), shape(dropdown.getBoundingClientRect(), 12)]
        : [shape(new DOMRect(0, 0, window.innerWidth, el.getBoundingClientRect().height), PALETTE_RADIUS)];
      send({ cmd: "palette_shape", shapes });
    };
    const ro = new ResizeObserver(report);
    ro.observe(el);
    // Again once the window changed size: of two reports in quick succession
    // the later one can get lost on Linux, and the window would stay too short.
    window.addEventListener("resize", report);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", report);
    };
  }, [state]);
  const close = () => send({ cmd: "palette_close" });
  // The window's colour and the space's accent, as the sidebar and the top
  // bar wear them: the menu follows the theme the user chose.
  const space = state?.sidebar.spaces.find((s) => s.id === state.active_space);
  const theme = state ? { ["--bg" as string]: state.chrome, ["--space" as string]: accentCss(space?.accent), ["--space-soft" as string]: accentCss(space?.accent, 0.14) } : undefined;
  return (
    <div ref={root} style={theme}>
      {state && mode === "spaces" && <SpacePicker state={state} onClose={close} />}
      {state && mode !== "spaces" && (
        <CommandBar
          mode={mode}
          splitSide={side}
          profileFor={profileFor}
          state={state}
          onClose={close}
          onOpenArchive={() => { send({ cmd: "show_archive" }); close(); }}
          onOpenSettings={() => { send({ cmd: "new_tab", url: "magnetite://ui/settings" }); close(); }}
        />
      )}
    </div>
  );
}

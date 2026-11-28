# ADR-0016: Magnetite's own pages are a GPUI app in WebAssembly

- Status: proposed (2026-11-25). Nothing is built. The work and its order
  are in [docs/development/gpui-plan.md](../development/gpui-plan.md);
  phase 0 there decides whether this ADR is accepted or rejected.

## Context

Magnetite's own UI is a React and TypeScript app (`crates/ui/web`, about
17,400 lines) that CEF shows at `magnetite://ui/`. ADR-0002 chose a web
sidebar in Alloy-style browsers, and that stays: the frame, the content
windows (ADR-0004), the overlays, float bars, scheme handler and message
router do not change.

What the TypeScript costs:

- **Two languages for one model.** `bridge.ts` repeats the Rust types of
  `UiState` (`crates/app/src/state.rs`) and of `magnetite-core` by hand;
  a field renamed on one side breaks the other at run time.
- **Two toolchains.** Node, Vite, Tailwind and TypeScript in CI and in
  every release build, next to Cargo.
- **Two ways to texts.** `src/i18n.tsx` next to `magnetite_ui::t!`, both
  reading `crates/ui/locales`.

[GPUI](https://gpui.rs/) is the GPU-drawn Rust UI framework of the Zed
editor. [rake](https://github.com/1bye/rake) is an app framework on GPUI
with a web target: the app is compiled to `wasm32-unknown-unknown` and
draws on a WebGPU canvas. [gpui-motion](https://github.com/1bye/gpui-motion)
is an animation library for GPUI.

## Options

1. **Keep React.** Costs nothing new.
2. **Share types only.** Generate `bridge.ts` from the Rust types
   (`ts-rs` or similar). Removes the type drift and nothing else.
3. **The pages in Rust: rake's web target, inside the existing CEF
   browsers.** The same pages at the same addresses, the same `setState`
   and `magnetiteQuery` protocol, drawn by GPUI in a canvas. Types and
   texts come from the Rust crates directly; Node leaves the build.

## Decision (proposed)

Option 3, if phase 0 of the plan passes:

- **CEF and the engine do not change**, apart from serving `.wasm` as
  `application/wasm` in `scheme.rs`. `magnetite://` is already a secure
  scheme (`scheme_options`), which WebGPU needs.
- **The protocol does not change.** The Rust app registers
  `window.__magnetite.setState` and calls `window.magnetiteQuery` through
  `wasm-bindgen`. rake documents no JavaScript interop of its own, so this
  is ours.
- **Types are shared.** The app deserialises the state with
  `magnetite-core`'s types (serde only, builds for wasm). `UiState` gets a
  `Deserialize` twin the app crate and the UI crate both use, in place of
  `bridge.ts`.
- **Texts** through `magnetite_ui::t!`, the language read from
  `<html lang>`, which `scheme.rs` sets today.
- **One GPUI for the whole UI crate.** rake pins `gpui-pre =0.3.11`.
  gpui-motion's adapters are for `gpui-ce =0.2.2` and GPUI Kit 0.7.3, not
  for rake's GPUI; see "Risks".
- **Page by page.** Each `magnetite://ui` address is served by React or by
  the Rust app until all have moved.

## Risks phase 0 must answer

- **Accessibility.** A canvas has no accessibility tree. The React UI has
  one from Chromium (281 `aria-`/`role` uses today). rake says its web
  target is not a verified screen-reader interface. Without an answer
  (a hidden ARIA mirror of the views, or GPUI accessibility that reaches
  the page), this option is rejected.
- **Text input.** rake lists IME and clipboard as checks still to do for
  its web target. The command bar, the address row, dialogs and settings
  are text fields.
- **Transparency.** Popups, float bars and the notifications rely on a
  transparent page around a rounded shape. The canvas must draw with alpha.
- **Cost per surface.** Every `magnetite://ui` surface is its own browser
  (sidebar, top bar, developer bar, overlays, float bars): each loads the
  wasm and opens a WebGPU device. Start time and RSS are measured against
  React's.
- **Animation.** No gpui-motion adapter fits rake's GPUI. Its portable
  core (animation math, no dependencies) can be driven by a small adapter
  of ours; or animation waits for an upstream adapter.
- **Alpha libraries.** rake is alpha, unqualified on Windows and Linux.
  Versions are pinned exactly and bumped deliberately, as with CEF.

## Consequences

- If accepted, `crates/ui/web` is replaced by a Rust crate whose build
  output lands where `EngineConfig::ui_dir` reads it today. Node leaves CI.
- The `--ui-url` development server becomes `rake dev --target web`.
- CDP checks of the sidebar (`tools/`) can no longer read the DOM of our
  pages; they read state through `Runtime.evaluate` on a hook the app
  exposes, and screenshots.

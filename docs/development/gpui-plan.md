# Plan: Magnetite's pages in GPUI, rake and gpui-motion

The decision and its reasons are [ADR-0016](../adr/0016-ui-in-gpui.md).
This file is the order of work. Nothing here is built yet.

Scope: only `crates/ui/web` (React and TypeScript) is replaced. CEF, the
engine, the app crate's logic, the windows and the protocol between them
stay. Each phase ends in a working browser on `main`; addresses not moved
yet are still served by React.

## The libraries

| Library | Crate | Used for |
|---|---|---|
| [rake](https://github.com/1bye/rake) | `rake-app` `0.1.0-alpha.7`, renamed `rake` | web target (`wasm32`, WebGPU canvas), `view!` markup, typed routes, async loaders |
| [GPUI](https://gpui.rs/) | `gpui-pre =0.3.11`, as rake pins it | layout, drawing, text, input, actions, `Entity` state |
| [gpui-motion](https://github.com/1bye/gpui-motion) | `gpui-ce-motion` `0.4`, portable core only (no `gpui` feature) | springs, tweens, presence, layout math |

gpui-motion's ready adapters need `gpui-ce =0.2.2` or GPUI Kit 0.7.3;
rake uses `gpui-pre =0.3.11` and GPUI Kit 0.9.0, and Kit is native-only
anyway. So only gpui-motion's portable core fits, with a small adapter of
ours (phase 0, item 6).

Toolchain: rake needs Rust 1.98, the repo pins 1.99. `wasm32-unknown-unknown`
and a `wasm-bindgen-cli` matching `Cargo.lock` join `rust-toolchain.toml`
and CI. Licences: all MIT or Apache-2.0, compatible with EUPL-1.2
(`docs/legal/license-compatibility.md`, `deny.toml`,
`THIRD_PARTY_NOTICES.md` follow).

## Shape

```
crates/ui/web   (React, Vite)          ->  crates/ui/app   (Rust, wasm32, rake)
  bridge.ts     (hand-written types)   ->  magnetite-core types + UiState twin (serde)
  i18n.tsx      (locale JSON at run)   ->  magnetite_ui::t! (compiled in)
  Route.tsx     (path -> page)         ->  rake typed routes, same paths
  index.css     (Tailwind tokens)      ->  one Rust Theme
  dist/         (what scheme.rs serves)->  dist/ (index.html, .js glue, .wasm)
```

- **Bridge.** A `bridge` module with `wasm-bindgen`: it defines
  `window.__magnetite.setState` (and the other calls Rust makes into the
  page today), deserialises the JSON into the state `Entity` and calls
  `cx.notify()`. `send(cmd)` wraps `window.magnetiteQuery`. The JSON on the
  wire does not change, so React and Rust pages can run side by side.
- **Types.** `UiState` in `crates/app/src/state.rs` borrows (`Cow`, `&'a`).
  A plain owned twin with `Deserialize` goes into a module both crates use
  (in `magnetite-core`, which stays serde-only), with a test that
  serialising the one and reading it as the other round-trips. Commands
  (`app/commands.rs`) get an `enum` with `Serialize` on the UI side,
  checked against the app's parser by the same test.
- **Texts.** `magnetite_ui` builds for wasm (no dependencies). At start the
  app reads `document.documentElement.lang`, which `scheme.rs` writes into
  `index.html`, and calls `set_language`.
- **Icons.** The Solar icons `Glyphs.tsx` and `Icons.tsx` use, as SVG
  assets in the crate.

## Phase 0: spike (decides the ADR)

A branch, the sidebar's tab list only, against 500 rows of sample state.
On Windows 11, in a release build of Magnetite:

1. **It runs in CEF.** The rake web build loads at `magnetite://ui/`
   (add `"wasm" => "application/wasm"` to `scheme.rs`), WebGPU gets a
   device in an Alloy browser, the canvas fills the view and follows its
   resizes and the display's scale.
2. **Bridge.** `setState` from the app reaches the view; a click sends
   `activate_tab` and the page in front changes.
3. **Transparency.** A rounded popup in an overlay browser with the page
   behind showing through.
4. **Text.** A text field with IME (Japanese), copy and paste, selection.
5. **Accessibility.** Narrator reads the list and its buttons. If GPUI's
   web canvas offers nothing, try a hidden ARIA mirror the views write;
   if that is not workable, the ADR is rejected.
6. **Motion.** gpui-motion's core driving a row's enter and exit, frames
   requested only while it moves.
7. **Numbers.** Against the React sidebar with the same state: time to
   first paint of the sidebar, RSS of its renderer and of the GPU process,
   wasm size, scrolling 500 rows; then with all surfaces of a normal
   window open (sidebar, top bar, an overlay).

Exit: ADR-0016 accepted with the answers written into it, or rejected.

## Phase 1: the crate

`crates/ui/app` with the bridge, the state `Entity`, the shared types and
their round-trip test, the theme, texts, icons, the route table, and the
build: `rake bundle --target web` (or Cargo plus `wasm-bindgen`) writing
to the directory `EngineConfig::ui_dir` reads. During the move the build
puts the React output and the Rust output together, and a list of moved
paths in the scheme decides which `index.html` an address gets.

## Phases 2 to 5: the pages

In this order, each its own pull request, each checked in a running build
against the specs it names (`docs/spec/README.md`: a spec changes with
behaviour):

| Phase | Addresses | Web files today | Specs |
|---|---|---|---|
| 2 | `/` (sidebar), `/?float` | `App.tsx`, `Rows.tsx`, `SpaceSwitcher.tsx`, `SpacePicker.tsx`, `LibraryButton.tsx`, `MediaBar.tsx`, `PinnedExtensions.tsx`, `NewMenu.tsx`, `SidebarResizer.tsx`, `ArchiveView.tsx`, `BookmarksView.tsx`, `HistoryView.tsx`, `DownloadsView.tsx`, `dnd.ts`, `downloadDrag.ts`, `useSpaceSwipe.ts`, `useSidebarShortcuts.ts`, `ContextMenu.tsx` | sidebar, spaces, archive, bookmarks, history, downloads, media, smart-folders, web-panels |
| 3 | `/topbar`, `/popup`, `/devbar`, `/device` | `TopBar.tsx`, `TopBarPopup.tsx`, `AddressRow.tsx`, `SitePanel.tsx`, `DevBar.tsx`, `DeviceBar.tsx` | site-controls, developer |
| 4 | `/command`, `/switcher`, `/notifications`, `/panel-grip`, `/splitdrop`, `/space`, `/smart-folder`, `/capture`, `/empty` | `CommandPalette.tsx`, `CommandBar.tsx`, `Switcher.tsx`, `Notifications.tsx`, `CaptureToast.tsx`, `PanelGrip.tsx`, `SplitDrop.tsx`, `SpaceDialog.tsx`, `SmartFolderDialog.tsx`, `CaptureOverlay.tsx`, `Empty.tsx` | command-bar, split-view, peek, sharing |
| 5 | `/settings`, `/welcome`, `/downloads`, `/licenses`, `/shared` | `SettingsPage.tsx` + `settings/`, `Welcome.tsx`, `DownloadsPage.tsx`, `Licenses.tsx`, `Shared.tsx` | settings, first-start, downloads, import, sync, shortcuts, extensions |

Notes per phase:

- **Sidebar lists** use GPUI's `uniform_list`, so only rows in view are
  laid out (ADR-0004: 500 items, a few loaded).
- **Drag and drop** inside a surface is GPUI's own drag; the rules stay in
  `magnetite-core`. Drags that leave the surface already go through
  commands (`split_drag_start`, `offer_download`) and keep doing so.
- **Shortcuts** the pages handle themselves (`useSidebarShortcuts.ts`)
  become GPUI actions; the keys come in the state (`UiState::keys`) as now.
- **Async work** (smart folders, history queries) uses rake's loaders;
  CPU-heavy work, if any, `rake::web::run_worker`.

## Animation

What the pages animate in CSS today, and the gpui-motion core piece. All
motion follows the system's reduced-motion setting.

| What | gpui-motion |
|---|---|
| Space switch (sidebar slides with the swipe) | `MotionValue` on `x`, `Spring::visual`, `coast` on release |
| Rows added, removed, archived | presence (enter, exit), keyed by tab id |
| Folders opening, rows reordering | spring on height and position |
| Float bars, popups, dialogs, notifications appearing | enter and exit on opacity and `y` |
| Hover and press | short tween on the row's background |

Window-level motion (a peek opening, float bar windows sliding) is the
engine's and stays as it is.

## Phase 6: removal

With every address moved: `crates/ui/web`, `scripts/locales.mjs`, Node in
CI (`.github/actions/setup`, `ci.yml`, `release.yml`), the React/Rust
switch in the scheme, `bridge.ts`. `crates/ui/src/lib.rs`'s comment,
`docs/architecture.md` (the crate table's `crates/ui/web` row),
`docs/development/building.md`, `translating.md` and `CONTRIBUTING.md`
are rewritten. The `--ui-url` development server is `rake dev --target web`.

## Tests

- The round-trip test of state and commands between the app crate and
  the UI crate (phase 1), in CI.
- View tests with GPUI's test context: sample state in, action dispatched,
  the command sent asserted.
- End-to-end checks over CDP keep working for pages; for our own pages
  they read state from a hook the app exposes (`window.__magnetite`) and
  compare screenshots, since there is no DOM to query.

## Open questions for phase 0

- Accessibility of a GPUI canvas in Chromium, or the cost of an ARIA mirror.
- IME and clipboard in rake's web target inside CEF.
- Startup and memory with one wasm instance and WebGPU device per surface.
- Who writes the gpui-motion adapter for `gpui-pre`: us, or upstream.

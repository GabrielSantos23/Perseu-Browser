# UI changes to make

A to-do list, done one item at a time. Each item keeps its original number,
says what is wanted, links its reference image(s) in
[`docs/assets/ui-changes`](../assets/ui-changes), and names where the
work probably starts. "Probably" means the file was found by a quick search,
not read. When an item is done, tick it and change its spec in
`docs/spec/` in the same pull request.

Unless an item says otherwise: **colours follow the theme the user chose**
(theme, tint, space accent), not the dark grey of the screenshots, and texts
go through `crates/ui/locales` (en, de, pt-BR).

The references are screenshots of another browser. Copy their layout and
feel, not their name or features. Entries Magnetite does not have, such as
"New chat", "Chats", "Quit Ask", "About Ask", and the Assistant, Providers,
Models and Memory settings, are left out unless decided otherwise.

## Added on request

- [x] **A loading cover for reopened pages** (2026-11-27): the tab's last picture, blurred and dotted with a sweep, over the page while it loads (`tab_shots.rs`, `Loading.tsx`, `Engine::open_cover`). Pictures are now kept on disk, so previews survive a restart too.

## Bugs

- [x] **Page border on a maximized window.** The pages touched the screen's right and bottom edges: a maximized window reaches 8 px past its display, and the gap was measured from the window. `content_panel_in_screen` now cuts to the display while maximized (fixed 2026-11-27, checked by window bounds).

- [ ] **3. Space settings close when the pointer is over a page.** Open the
  space settings, move the pointer over a link in the page area: the dialog
  closes. Expected: it stays open until the user closes it, clicks outside
  it or presses Esc.
  Probably: `SpaceDialog.tsx` closes on `window` `blur` (line ~65), and
  hovering a page seems to take focus from the overlay window
  (`overlay.rs`). `dismiss.ts` does the same for other popups, so they may
  have the same bug.
  Found (recording plus a DevTools hook): with the pointer on a link
  (SponsorBlock's help page, its "Doar" button), Chromium fires its own
  `blur` in the dialog (`isTrusted`, `document.hasFocus()` false) while the
  dialog is still the window in front. Fix waiting for a check:
  `SpaceDialog.tsx` and `SmartFolderDialog.tsx` close only on the `blur`
  the app sends (untrusted), and on Windows `overlay.rs` sends it only
  when another program comes to the front, or the frame after a click
  (`win::foreground_is_away`); a click into a page sends it through
  `blur_overlay`. Last finding: on hover the window in front was briefly
  none, which counted as "another program"; now it does not. Not
  reproduced with synthetic input; still to be confirmed.
- [ ] **8. A Chrome tab flashes before an extension installs.** Installing
  from the Chrome Web Store shows a Chrome-style tab or window for a moment
  before the install. Expected: nothing flashes. Linked to item 1, which
  replaces that flow.
  Probably: `engine/src/extensions.rs`, `client.rs` (new browser/popup
  handling).
  Found: the window Chromium opens by itself around an install (`stray.rs`)
  was hidden on macOS only. Fix waiting for a check: Windows makes it
  see-through until it is closed (`win::set_window_shown`).
- [ ] **11. The back, forward and reload buttons are often not drawn
  correctly.** Find out first when they are wrong: wrong enabled state,
  missing icons, or bad layout, in the sidebar or in the top bar.
  Probably: `TopBar.tsx` (`can_go_back`, line ~75), `AddressRow.tsx`, the
  navigation buttons in `App.tsx`.
  Not reproduced on 2026-11-27: needs a screenshot of when it happens.

## Extensions

- [ ] **1. Our own extension install dialogs** instead of Chrome's.
  Three steps:
  1. Confirm: extension icon, "Add “Name”?", what it can do, Cancel /
     Add extension. ![](../assets/ui-changes/01-ext-confirm.png)
  2. Downloading: icon, "Adding “Name”", "Downloading from the Chrome Web
     Store.", a progress bar, "9.2 MB of 9.2 MB", Hide.
     ![](../assets/ui-changes/01-ext-downloading.png)
  3. Added: "“Name” is added", "Manage it any time from Extensions in the
     toolbar.", a full bar, a "Pin to toolbar" checkbox, Done (Enter).
     ![](../assets/ui-changes/01-ext-added.png)

  Checked 2026-11-27: CEF has no hook for it (its extension API is gone
  since CEF 128); Chromium's `ExtensionInstallPrompt` draws the bubble in
  the browser process. Needs a new patch in magnetite-cef, beside the
  `extension-*.patch` files: hand the client the prompt (extension id,
  name, icon, permission lines) with accept and cancel, report the CRX
  download's progress, and the result with the pin choice. The engine then
  sends events and the app shows `Notifications.tsx`-style overlay pages
  for the three steps. Not started.
  Probably: `engine/src/extensions.rs`, an overlay page like
  `Notifications.tsx`.
- [x] **12. A better Extensions menu.** (Built 2026-11-27: `ExtensionsPanel` in `PinnedExtensions.tsx`, in the top bar's window and below the extension bar.) A popup with the title
  "Extensions", a settings icon at its top right, one row per extension
  (icon, name, pin button), and "Chrome Web Store" with an external-link
  icon at the bottom. The pinned icons stay beside the button.
  ![](../assets/ui-changes/12-extensions-menu.png)
  Probably: `PinnedExtensions.tsx`, `engine/src/extensions.rs`.

## Sidebar

- [x] **4. A downloads button at the bottom left.** (Built 2026-11-27: `DownloadsButton.tsx`; no folder icon yet, the app has no command to open the download folder.) It replaces the button
  there now. A click opens a floating panel above it: title "Downloads",
  a folder icon at the top right, the list (or "No downloads" with an icon
  when empty), and at the bottom "All downloads" with its shortcut
  (Ctrl+Alt+L). ![](../assets/ui-changes/04-downloads.png)
  Probably: `App.tsx`, `LibraryButton.tsx`, `DownloadsView.tsx`.
- [x] **5. A menu on the space icon.** (Built 2026-11-27 in `App.tsx`, with a new `quit` command; Bookmarks opens the view, no submenu. The footer's space icons and "+" are gone; spaces are reordered in Settings → Spaces.) A click on the active space's name
  or icon at the bottom opens one menu with these sections:
  - Spaces: each space with its icon and shortcut (Alt+1…), "Edit space",
    "New space".
  - New tab, New window, New private window, each with its shortcut.
  - History, Extensions, Downloads, Bookmarks (submenu), Settings, Send
    feedback.
  - Quit, in red, with Ctrl+Q.

  Also remove the "new space" button on the right of the space bar.
  ![](../assets/ui-changes/05-space-menu.png)
  Probably: `SpaceSwitcher.tsx`, `SpacePicker.tsx`, `NewMenu.tsx`.
- [x] **6. A new menu for a right click on empty sidebar space.** (Built 2026-11-27: New tab, New folder, New smart folder, New split view, Clear Today tabs, Reopen closed tab, Fold all folders, Hide sidebar. Left out: Tidy tabs, Sort tabs, Layout, "Show in sidebar", which Magnetite does not have yet.) Sections
  with icons and shortcuts: New tab, New folder; Tidy tabs (disabled when
  not available), Clear tabs (red), Reopen closed tabs; "Show in sidebar"
  with Bookmarks and its count; Sort tabs, Fold everything, Layout
  (submenu), Hide sidebar. ![](../assets/ui-changes/06-sidebar-menu.png)
  Decide which of these Magnetite has already, which are new (Tidy tabs,
  Sort tabs, Fold everything, Layout), and which are left out.
  Probably: `ContextMenu.tsx`, `App.tsx` (`onContextMenu`), `Rows.tsx`.
- [x] **7. A preview when hovering a tab.** (Built 2026-11-27: `TabPreview.tsx`, `UiCommand::TabPreview`, `Engine::open_beside_sidebar`. A hidden tab's window draws nothing, so the picture is the last one taken while the tab was in front; one is taken whenever the pointer rests on a row.) After a short wait, a card
  beside the row shows a screenshot of the page, its title and its host.
  ![](../assets/ui-changes/07-tab-preview.png)
  Open questions: where screenshots come from for loaded tabs (CEF capture,
  `engine/src/capture.rs`) and what an unloaded tab shows (the last
  screenshot, or only title and host). The card lies over the page, so it
  is probably an overlay window (`overlay.rs`), not part of the sidebar
  page.

## Page and window layout

- [x] **2. Smaller site controls, with the rest in a submenu.** (Built 2026-11-27 in `SitePanel.tsx`. Bookmark in place of Share, which did nothing outside macOS; no reader view or "Move to a new window", which Magnetite does not have.) The panel
  behind the address row becomes:
  - A row of four large buttons: copy link, share, screenshot, reader
    (or the actions Magnetite has).
  - "Extensions" with the extensions' icons, a "+" tile, and "Manage".
  - The site's host with "Show all", then its rows (for example Developer
    tools: Closed).
  - At the bottom, "Secure" (connection state) and a "…" button opening a
    menu: Copy address, Move to a new window, Clear cookies (red, "Signs you
    out of <host>"), Reset permissions, All site settings…

  ![](../assets/ui-changes/02-site-controls.png)
  ![](../assets/ui-changes/02-site-controls-more.png)
  Probably: `SitePanel.tsx`, `AddressRow.tsx`, `docs/spec/site-controls.md`.
- [x] **9. A top bar that belongs to the page area.** (Built 2026-11-27 in `frame.rs` and `floatbar.rs`; checked by window positions in a running build.)
  - The top bar takes its own space: the page is resized below it, never
    covered.
  - The top bar and the sidebar must never overlap, even when both are
    hidden and slide out.
  - When only the top bar is hidden, it slides out beside the sidebar (to
    its right), not across it.

  Probably: `engine/src/frame.rs` (top bar view and its height),
  `engine/src/floatbar.rs` (hidden bars), `TopBar.tsx`,
  `docs/spec/sidebar.md`.

## Settings

- [x] **10. Redesign the settings page.** (Restyled 2026-11-27: plain title, flat rows, quieter list, `/` to search, Layout as picture cards. Left out: a profile row (Magnetite has no account), parent/child sections, a live window preview.)
  - On the left: "Settings", a search field (with `/`), the profile,
    then the sections with icons, sub-pages indented below their section
    (Organization → Spaces, Tidy tabs; Privacy & security → Privacy,
    Private browsing, Passwords).
  - On the right: the section title, then rows of label, a description in
    a lighter colour, and a control on the right (segmented buttons,
    toggles, colour dots).
  - Appearance starts with a live preview of the window, then layout cards
    (Compact, Docked, Sidebar, Floating).

  ![](../assets/ui-changes/10-settings.png)
  Map Magnetite's existing sections onto this layout. New options in the
  screenshot (layouts, omnibox style, bookmarks bar, show full URL) are
  separate items for later.
  Probably: `SettingsPage.tsx`, `settings/`.

## Suggested order

Bugs first (3, 11, 8), then small sidebar changes (4, 5, 6), then the
extensions menu (12), site controls (2), settings (10), tab previews (7),
the top bar layout (9), and the install dialogs (1), which may need CEF
work.

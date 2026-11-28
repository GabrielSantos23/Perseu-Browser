//! Short-lived overlay windows above the page area: a frameless child window
//! of the frame with an Alloy browser showing a `magnetite://ui` page. Used by
//! the capture tool (covering one page) and the command palette (centred,
//! sized to its content). At most one exists; it closes when its task is done.
//! The quick search is the palette in a window of its own (not the frame's
//! child), on the screen with the pointer and above other apps' windows.
//! The notification panel (`notifications.rs`) is built the same way but
//! has a slot of its own.

use cef::*;

use crate::client::MagnetiteClient;
use crate::engine::Engine;
use crate::events::ContentId;

impl Engine {
    /// Screen bounds (DIP) of page `id`'s window.
    pub fn content_bounds(&self, id: ContentId) -> Option<Rect> {
        Some(self.lock().contents.get(&id)?.window.clone()?.bounds())
    }

    /// Open `url` in an overlay exactly covering page `id`. Replaces an
    /// overlay that is already open.
    pub fn open_overlay(&self, over: ContentId, url: &str) -> bool {
        let Some(bounds) = self.content_bounds(over) else {
            return false;
        };
        self.open_overlay_with(bounds, url, 10.0, false, true)
    }

    /// Open `url` exactly over page `id`, without the keyboard: a cover
    /// while the page loads. Replaces an overlay that is already open.
    pub fn open_cover(&self, over: ContentId, url: &str) -> bool {
        let Some(bounds) = self.content_bounds(over) else {
            return false;
        };
        let shown = self.open_overlay_with(bounds, url, 10.0, false, false);
        // Made on top of everything: back down to right above its page.
        if shown {
            self.raise_cover(over);
        }
        shown
    }

    /// Put the overlay above the pages again, without the keyboard: a page
    /// that comes forward as it loads would hide a cover over it.
    pub fn raise_overlay(&self) {
        let window = self.lock().overlay.clone();
        if let Some(w) = window {
            w.bring_to_top();
        }
    }

    /// Put the cover back right above page `over`, which comes forward as
    /// it loads, and no higher: the floating sidebar and top bar, and the
    /// windows at the edges that bring them out, stay above it.
    pub fn raise_cover(&self, over: ContentId) {
        let window = self.lock().overlay.clone();
        let Some(window) = window else { return };
        #[cfg(target_os = "windows")]
        if let Some((page, _)) = self.content_handles(over) {
            crate::win::place_above(window.window_handle(), page.window_handle());
        } else {
            window.bring_to_top();
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = over;
            window.bring_to_top();
        }
        // The loading page came forward, over a floating sidebar or top bar
        // that is out too: they go back in front, or the pointer would leave
        // them for the page and they would slide away (a tab picked in the
        // floating sidebar, while its page loads).
        self.raise_float_panels();
    }

    /// Close the overlay if its page's address starts with `prefix`: one
    /// opened since in its place stays.
    pub fn close_overlay_showing(&self, prefix: &str) {
        let url = (self.lock().overlay.as_ref())
            .and_then(|w| w.child_view_at(0)?.as_browser_view()?.browser())
            .and_then(|b| b.main_frame())
            .map(|f| CefString::from(&f.url()).to_string());
        if url.is_some_and(|u| u.starts_with(prefix)) {
            self.close_overlay();
        }
    }

    /// Open `url` as a floating palette centred over the page area, `width`
    /// wide (narrower if the area is), starting `height` tall; the page can
    /// grow it with `resize_overlay`.
    pub fn open_palette(&self, url: &str, width: i32, height: i32) -> bool {
        let area = self.content_rect();
        let width = width.min(area.width - 48).max(320);
        // About a sixth down: where the eye already is, above the page's middle.
        let top = area.y + area.height / 6;
        let mut bounds = Rect {
            x: area.x + (area.width - width) / 2,
            y: top,
            width,
            height,
        };
        // Only the command bar's page reports its shape (`shape_palette`):
        // the dialogs opened here (a space's settings, a smart folder) keep
        // their own window, which grows as they ask.
        if !url.starts_with(COMMAND_URL) {
            return self.open_overlay_with(bounds, url, 14.0, true, true);
        }
        bounds.height = (area.y + area.height - top - 16).max(height);
        self.with_palette_shadow(|| {
            self.lock().palette_cut = Some(height);
            self.open_overlay_with(bounds, url, PALETTE_RADIUS, true, true)
        })
    }

    /// Open the command palette with `open`, its shadow below it until it
    /// closes (`drop_overlay`): cut to its shape, it has none from Windows.
    /// Windows only.
    pub(crate) fn with_palette_shadow(&self, open: impl FnOnce() -> bool) -> bool {
        let shown = open();
        #[cfg(target_os = "windows")]
        {
            let overlay = self.lock().overlay.clone();
            if let (true, Some(frame), Some(overlay)) = (shown, self.frame_window(), overlay) {
                // Windows places its windows in pixels.
                let area = display_convert_screen_rect_to_pixels(Some(&self.content_rect()));
                crate::win::show_palette_shadow(frame.window_handle(), overlay.window_handle(), &area);
            }
        }
        shown
    }

    /// The command palette's page says what of its window shows: rounded
    /// rectangles `[x, y, width, height, radius]` in the window's pixels.
    /// Windows only (`win::shape_palette`).
    pub fn shape_palette(&self, shapes: &[[i32; 5]]) {
        #[cfg(target_os = "windows")]
        let overlay = self.lock().overlay.clone();
        if let Some(w) = overlay {
            crate::win::shape_palette(w.window_handle(), shapes);
        }
        #[cfg(not(target_os = "windows"))]
        let _ = shapes;
    }

    /// Open `url` as a panel centred over the page area, `width` by `height`
    /// (smaller if the area is), that never takes the keyboard: the keys go
    /// on to the page that has them. Replaces an overlay that is open.
    pub fn open_panel(&self, url: &str, width: i32, height: i32) -> bool {
        let area = self.content_rect();
        let width = width.min(area.width - 48).max(240);
        let height = height.min(area.height - 48).max(40);
        let bounds = Rect {
            x: area.x + (area.width - width) / 2,
            y: area.y + (area.height - height) / 2,
            width,
            height,
        };
        self.open_overlay_with(bounds, url, 14.0, true, false)
    }

    /// Whether the modifiers of the keys for the next tab (`Ctrl+Tab` until
    /// the user changes them; those for the previous tab if these have
    /// none) are held right now. `None` for keys without Cmd, Ctrl or
    /// Option. Chromium hands on no key-up of the key a shortcut took, so
    /// this is how the end of a round with the keys held (the tab
    /// switcher) is seen: macOS is asked, elsewhere the modifiers of the
    /// last key event count (`keys::note_modifiers`).
    #[allow(clippy::unused_self)] // an Engine method like its siblings
    pub fn tab_switch_keys_held(&self) -> Option<bool> {
        use crate::keymap::Action;
        let keys = crate::keys::combo_of(Action::NextTab)
            .or_else(|| crate::keys::combo_of(Action::PrevTab))?;
        use crate::keys::modifiers_held;
        (keys.primary || keys.ctrl || keys.alt)
            .then(|| modifiers_held(keys.primary, keys.ctrl, keys.alt))
    }

    /// Open `url` as the quick search: a floating palette of its own, near
    /// the top of the screen with the pointer and above other apps' windows,
    /// `width` wide, starting `height` tall.
    pub fn open_quick_search(&self, url: &str, width: i32, height: i32) -> bool {
        let area = crate::mini::pointer_screen_area();
        let width = width.min(area.width - 48).max(320);
        let bounds = Rect {
            x: area.x + (area.width - width) / 2,
            y: area.y + area.height / 5,
            width,
            height,
        };
        let outside = false;
        self.drop_overlay();
        {
            let mut inner = self.lock();
            inner.overlay_detached = true;
            inner.quick_from_outside = outside;
        }
        self.create_overlay(bounds, url, 14.0, true, true, Slot::Overlay, true)
    }

    /// Change the open overlay's height (kept inside the page area, or for
    /// the quick search, inside its screen).
    pub fn resize_overlay(&self, height: i32) {
        let (window, detached) = {
            let inner = self.lock();
            // A palette at its full height keeps it (`palette_at_full_height`).
            if inner.overlay_shaped {
                return;
            }
            (inner.overlay.clone(), inner.overlay_detached)
        };
        if let Some(w) = window {
            let mut b = w.bounds();
            let screen = || {
                display_get_nearest_point(Some(&Point { x: b.x, y: b.y }), 0).map(|d| d.work_area())
            };
            let area = if detached { screen() } else { None };
            let area = area.unwrap_or_else(|| self.content_rect());
            b.height = height.clamp(40, (area.y + area.height - b.y - 16).max(40));
            w.set_bounds(Some(&b));
        }
    }

    pub(crate) fn open_overlay_with(
        &self,
        bounds: Rect,
        url: &str,
        radius: f64,
        shadow: bool,
        activate: bool,
    ) -> bool {
        self.drop_overlay();
        self.lock().overlay_detached = false;
        self.create_overlay(bounds, url, radius, shadow, activate, Slot::Overlay, false)
    }

    /// Create a frameless window over the page area with our UI at `url`,
    /// filling `slot` once it exists; `detached`, a window of its own above
    /// other apps' windows instead of the frame's child.
    #[allow(clippy::unused_self, clippy::too_many_arguments)] // an Engine method like its siblings
    pub(crate) fn create_overlay(
        &self,
        bounds: Rect,
        url: &str,
        radius: f64,
        shadow: bool,
        activate: bool,
        slot: Slot,
        detached: bool,
    ) -> bool {
        let mut client = MagnetiteClient::overlay();
        let mut delegate = OverlayViewDelegate::new();
        let Some(view) = browser_view_create(
            Some(&mut client),
            Some(&CefString::from(url)),
            Some(&BrowserSettings {
                background_color: 0xFF00_0000,
                ..Default::default()
            }),
            None,
            None,
            Some(&mut delegate),
        ) else {
            return false;
        };
        let mut wd =
            OverlayWindowDelegate::new(view, bounds, radius, shadow, activate, slot, detached);
        window_create_top_level(Some(&mut wd));
        true
    }

    /// Whether an overlay (palette, dialog, panel) is open.
    pub fn overlay_open(&self) -> bool {
        self.lock().overlay.is_some()
    }

    /// Close the overlay. A quick search opened from another app and
    /// closed without a pick gives that app the keyboard back.
    pub fn close_overlay(&self) {
        let back = {
            let mut inner = self.lock();
            let back =
                inner.overlay.is_some() && inner.overlay_detached && inner.quick_from_outside;
            inner.quick_from_outside = false;
            back
        };
        self.drop_overlay();
        let _ = back;
    }

    /// The keyboard went to a page while an overlay is open: its page is
    /// told with a `blur`, which closes the palette as a click elsewhere
    /// does: Windows and Linux send none when the click goes to another
    /// window of ours.
    pub(crate) fn blur_overlay(&self) {
        let browser = (self.lock().overlay.as_ref())
            .and_then(|w| w.child_view_at(0)?.as_browser_view()?.browser());
        if let Some(frame) = browser.and_then(|b| b.main_frame()) {
            crate::trace("overlay blur: a page took the keyboard");
            self.eval_in_ui(&frame, "window.dispatchEvent(new Event('blur'))");
        }
    }

    /// Close the overlay window, if one is open.
    fn drop_overlay(&self) {
        #[cfg(target_os = "windows")]
        crate::win::hide_palette_shadow();
        self.lock().overlay_shaped = false;
        let window = self.lock().overlay.take();
        if let Some(w) = window {
            w.close();
        }
    }
}

wrap_browser_view_delegate! {
    struct OverlayViewDelegate {}
    impl ViewDelegate {}
    impl BrowserViewDelegate {
        fn browser_runtime_style(&self) -> RuntimeStyle { RuntimeStyle::ALLOY }
        fn on_popup_browser_view_created(
            &self,
            _browser_view: Option<&mut BrowserView>,
            _popup_browser_view: Option<&mut BrowserView>,
            _is_devtools: ::std::os::raw::c_int,
        ) -> ::std::os::raw::c_int {
            1
        }
    }
}

/// The command bar's page (`CommandPalette.tsx`).
const COMMAND_URL: &str = "magnetite://ui/command";

/// Corner radius of the command palette's window, in points.
pub(crate) const PALETTE_RADIUS: f64 = 18.0;

/// Where the engine keeps an overlay window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Slot {
    /// Capture tool, palette, dialogs: one at a time.
    Overlay,
    /// The notification panel: never takes the keyboard.
    Notifications,
}

impl Slot {
    fn get(self, inner: &mut crate::engine::Inner) -> &mut Option<Window> {
        match self {
            Self::Overlay => &mut inner.overlay,
            Self::Notifications => &mut inner.notifications,
        }
    }
}

wrap_window_delegate! {
    struct OverlayWindowDelegate {
        view: BrowserView,
        bounds: Rect,
        radius: f64,
        shadow: bool,
        activate: bool,
        slot: Slot,
        detached: bool,
    }
    impl ViewDelegate {}
    impl PanelDelegate {}
    impl WindowDelegate {
        fn on_window_created(&self, window: Option<&mut Window>) {
            let Some(window) = window else { return };
            window.set_to_fill_layout();
            let mut v = View::from(&self.view);
            window.add_child_view(Some(&mut v));
            window.set_bounds(Some(&self.bounds));
            #[cfg(target_os = "windows")]
            crate::win::round_window_corners(window.window_handle(), self.shadow);
            // A palette opens as tall as it may ever grow, cut to the
            // height it asked for: it changes its shape as its results come
            // and go (`shape_palette`), never its size. A window that grows
            // shows its old picture stretched until Chromium draws anew.
            #[cfg(target_os = "windows")]
            // Its own statement: a lock in the `if let` would be held through
            // the block, which locks again (a hang).
            let cut = Engine::global().lock().palette_cut.take();
            if let Some(height) = cut {
                let handle = window.window_handle();
                let scale = crate::win::scale_of(handle);
                #[allow(clippy::cast_possible_truncation)] // pixels of a window
                let px = |v: f64| (v * scale).round() as i32;
                crate::win::shape_palette(handle, &[[0, 0, px(f64::from(self.bounds.width)), px(f64::from(height)), px(self.radius)]]);
                Engine::global().lock().overlay_shaped = true;
            }
            *self.slot.get(&mut Engine::global().lock()) = Some(window.clone());
            if self.slot == Slot::Notifications {
                crate::floatbar::show_quietly(window);
                return;
            }
            // The quick search shows over other apps' windows too.
            if self.detached {
                window.set_always_on_top(1);
            }
            window.show();
            // Key window, so Esc reaches it and a click elsewhere cancels.
            if self.activate {
                window.activate();
                self.view.request_focus();
            }
            // Above the pages: on Windows a new window of the frame is not
            // by itself above the page that had the keyboard (in a split,
            // the palette opened behind it). macOS orders child windows.
            window.bring_to_top();
        }
        // Another program came to the front: the palette's page is told
        // with a `blur`, as macOS does by itself. (A click into one of our
        // pages is told by `blur_overlay`.)
        fn on_window_activation_changed(&self, window: Option<&mut Window>, active: ::std::os::raw::c_int) {
            // Windows: while it has the keyboard it stays above everything.
            // A page's own windows (the bubble with a hovered link's address)
            // bring that page's window to the front as they show, over the
            // palette or dialog, which then flickered or hid behind it (#3).
            // Given up as it loses the keyboard: it never stays over other
            // programs. (The quick search over other apps keeps it.)
            // Not the capture tool: a mini player stays above it, in reach.
            #[cfg(target_os = "windows")]
            if !self.detached
                && let Some(w) = window
                && !self.view.browser().and_then(|b| b.main_frame()).is_some_and(|f| {
                    CefString::from(&f.url()).to_string().starts_with("magnetite://ui/capture")
                })
            {
                w.set_always_on_top(active);
            }
            #[cfg(not(target_os = "windows"))]
            let _ = window;
            if active != 0 {
                return;
            }
            let Some(frame) = self.view.browser().and_then(|b| b.main_frame()) else {
                return;
            };
            let blur = move || Engine::global().eval_in_ui(&frame, "window.dispatchEvent(new Event('blur'))");
            // Windows: another window of ours taking activation (a page under
            // the pointer, a float bar) closed the space settings (#3); only
            // another program or the frame counts. The window in front is
            // known once the switch is done.
            // A click is told by its button, held while it activates.
            #[cfg(target_os = "windows")]
            let clicked = crate::win::mouse_button_down();
            #[cfg(target_os = "windows")]
            check_away(Box::new(blur), clicked, 0);
            #[cfg(not(target_os = "windows"))]
            blur();
        }
        fn on_window_destroyed(&self, window: Option<&mut Window>) {
            let engine = Engine::global();
            let mut inner = engine.lock();
            let slot = self.slot.get(&mut inner);
            if let (Some(w), Some(open)) = (window, slot.as_ref())
                && View::from(open).is_same(Some(&mut View::from(&*w))) != 0
            {
                *slot = None;
            }
        }
        fn parent_window(
            &self,
            _window: Option<&mut Window>,
            _is_menu: Option<&mut ::std::os::raw::c_int>,
            _can_activate_menu: Option<&mut ::std::os::raw::c_int>,
        ) -> Option<Window> {
            if self.detached {
                return None;
            }
            Engine::global().frame_window()
        }
        fn initial_bounds(&self, _window: Option<&mut Window>) -> Rect { self.bounds.clone() }
        fn is_frameless(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        fn with_standard_window_buttons(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 0 }
        fn can_close(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        // A window that cannot be resized keeps its first size as its
        // largest: the command bar could shrink to fit its content but
        // never grow, and showed one row of results.
        fn can_resize(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        // Not key, yet clickable at once: the first press is a real click
        // (macOS would otherwise spend it on activating the window).
        fn accepts_first_mouse(&self, _window: Option<&mut Window>) -> State { State::ENABLED }
        fn window_runtime_style(&self) -> RuntimeStyle { RuntimeStyle::ALLOY }
    }
}

/// How often, and how many times, an overlay that lost the front asks again
/// while an unseen window is in front (`foreground_is_away`): an Alt+Tab is
/// over well within it.
#[cfg(target_os = "windows")]
const AWAY_RECHECK_MS: i64 = 200;
#[cfg(target_os = "windows")]
const AWAY_RECHECKS: u32 = 15;

/// The overlay lost the front: `blur` its page once the switch is done and
/// it went to another program. While an unseen window is in front, asked
/// again (`attempt` of `AWAY_RECHECKS`); one that never goes counts as none.
#[cfg(target_os = "windows")]
fn check_away(blur: Box<dyn Fn() + Send>, clicked: bool, attempt: u32) {
    let delay = if attempt == 0 { 50 } else { AWAY_RECHECK_MS };
    Engine::post_delayed(
        Box::new(move || {
            let engine = Engine::global();
            if !engine.overlay_open() {
                return;
            }
            let frame = engine.frame_window().map(|w| w.window_handle());
            match crate::win::foreground_is_away(frame, clicked) {
                None if attempt < AWAY_RECHECKS => check_away(blur, clicked, attempt + 1),
                away => {
                    let away = away.unwrap_or(false);
                    crate::trace(&format!("overlay deactivated: clicked {clicked}, blur sent {away}"));
                    if away {
                        blur();
                    }
                }
            }
        }),
        delay,
    );
}

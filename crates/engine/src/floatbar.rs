//! The sidebar and the top bar as floating panels.
//!
//! While the docked sidebar is hidden, the pointer reaching the window's
//! edge on the sidebar's side (`win::set_edge_zone`) slides a second sidebar
//! page (`magnetite://ui/?float`) over the pages; it hides again when the
//! pointer leaves it. While the top bar hides itself (Settings → Appearance),
//! the pointer reaching the window's top (`win::set_top_zone`) slides a
//! second top bar page (`magnetite://ui/topbar?float`) down beside the docked
//! sidebar, and the pages move down to make room for it (`frame.rs`,
//! `top_bar_out`). Each is made ahead, hidden, then kept.

use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Instant;

use cef::*;

use crate::SidebarSide;
use crate::client::MagnetiteClient;
use crate::engine::Engine;

/// Gap between the panel and the window edges while the frame around the
/// pages shows; without it the panel reaches them, as the pages do.
const MARGIN: i32 = 6;
/// Width of the hover zone along the window's edge: the gap beside the
/// pages while the frame around them shows, and a little of the page.
const EDGE: i32 = 12;
/// Its width where a page reaches the window's edge (no frame): narrower,
/// so the page's own edge, its scrollbar on the right, stays in reach.
const EDGE_OVER_PAGE: i32 = 10;

/// A floating panel's window and page.
pub(crate) struct FloatBar {
    pub window: Option<Window>,
    pub view: BrowserView,
    pub shown: bool,
}

/// Which floating panel.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Panel {
    Sidebar,
    TopBar,
}

impl Panel {
    fn slot(self, inner: &mut crate::engine::Inner) -> &mut Option<FloatBar> {
        match self {
            Self::Sidebar => &mut inner.win.float_bar,
            Self::TopBar => &mut inner.win.float_top,
        }
    }

    fn url(self) -> &'static str {
        match self {
            Self::Sidebar => "magnetite://ui/?float",
            Self::TopBar => "magnetite://ui/topbar?float",
        }
    }
}

/// Where a panel grows from while it slides out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Grow {
    Left,
    Right,
    Top,
}

impl Engine {
    /// Show the floating sidebar at once (`true`) or hide it. Does nothing
    /// while the docked sidebar is visible.
    pub fn show_float_sidebar(&self, show: bool) {
        if show && self.sidebar_visible() {
            return;
        }
        self.show_panel(Panel::Sidebar, show);
    }

    /// `show_float_sidebar`, sliding the panel out from its window edge or
    /// back to it.
    pub fn slide_float_sidebar(&self, show: bool) {
        if show && self.sidebar_visible() {
            return;
        }
        self.slide_panel(Panel::Sidebar, show);
    }

    /// Slide the floating top bar down above the pages, or back up.
    pub(crate) fn slide_float_top_bar(&self, show: bool) {
        self.slide_panel(Panel::TopBar, show);
    }

    /// Hide the floating top bar at once: the top bar is off, or laid out.
    pub(crate) fn hide_float_top_bar(&self) {
        self.show_panel(Panel::TopBar, false);
    }

    fn show_panel(&self, panel: Panel, show: bool) {
        let Some(bounds) = self.panel_bounds(panel) else {
            return;
        };
        let existing = panel
            .slot(&mut self.lock())
            .as_ref()
            .map(|f| f.window.clone());
        match existing {
            Some(Some(window)) => {
                if show {
                    window.set_bounds(Some(&bounds));
                    show_quietly(&window);
                } else {
                    window.hide();
                }
            }
            None if show => self.create_panel(panel, bounds, true),
            // Window still being created (it shows itself when ready, if
            // `shown` says so), or nothing to hide.
            _ => {}
        }
        if let Some(f) = panel.slot(&mut self.lock()).as_mut() {
            f.shown = show;
        }
    }

    /// The window grows from its edge and never leaves the frame; the page
    /// pins its content to the far side (`App.tsx`, `TopBar.tsx`), so the
    /// content slides with the growing edge.
    fn slide_panel(&self, panel: Panel, show: bool) {
        let window = panel
            .slot(&mut self.lock())
            .as_ref()
            .and_then(|f| f.window.clone());
        let bounds = self.panel_bounds(panel);
        let shown = panel
            .slot(&mut self.lock())
            .as_ref()
            .is_some_and(|f| f.shown);
        let (Some(window), Some(target)) = (window, bounds) else {
            self.show_panel(panel, show);
            return;
        };
        if show == shown {
            return;
        }
        if let Some(f) = panel.slot(&mut self.lock()).as_mut() {
            f.shown = show;
        }
        let grow = match (panel, self.sidebar_side()) {
            (Panel::TopBar, _) => Grow::Top,
            (Panel::Sidebar, SidebarSide::Left) => Grow::Left,
            (Panel::Sidebar, SidebarSide::Right) => Grow::Right,
        };
        let counter = slide_counter(panel);
        let r#gen = counter.fetch_add(1, Ordering::Relaxed) + 1;
        // Resume from where an interrupted slide left the panel.
        let from = if window.is_visible() == 0 {
            0.0
        } else if grow == Grow::Top {
            (f64::from(window.bounds().height) / f64::from(target.height.max(1))).min(1.0)
        } else {
            (f64::from(window.bounds().width) / f64::from(target.width.max(1))).min(1.0)
        };
        let slide = Slide {
            window,
            target,
            grow,
            show,
            from,
            started: Instant::now(),
            counter,
            r#gen,
        };
        slide.step();
    }

    /// The floating sidebar and top bar that are out back in front: a page
    /// shown from them (a tab clicked in the floating sidebar) comes to the
    /// front over them, the pointer leaves them for it, and they slide away.
    pub(crate) fn raise_float_panels(&self) {
        let windows: Vec<Window> = {
            let mut inner = self.lock();
            [Panel::Sidebar, Panel::TopBar]
                .into_iter()
                .filter_map(|p| p.slot(&mut inner).as_ref().filter(|f| f.shown).and_then(|f| f.window.clone()))
                .collect()
        };
        for w in windows {
            w.bring_to_top();
        }
    }

    /// Whether the floating sidebar is out.
    pub fn float_sidebar_shown(&self) -> bool {
        self.lock().win.float_bar.as_ref().is_some_and(|f| f.shown)
    }

    /// Whether the floating top bar is out.
    pub(crate) fn float_top_bar_shown(&self) -> bool {
        self.lock().win.float_top.as_ref().is_some_and(|f| f.shown)
    }

    /// Where the floating top bar is on the screen, while it is out.
    pub(crate) fn float_top_bar_bounds(&self) -> Option<Rect> {
        let inner = self.lock();
        let f = inner.win.float_top.as_ref().filter(|f| f.shown)?;
        Some(f.window.as_ref()?.bounds())
    }

    /// The floating sidebar's page, once it exists.
    pub(crate) fn float_sidebar_browser(&self) -> Option<Browser> {
        self.lock()
            .win
            .float_bar
            .as_ref()
            .and_then(|f| f.view.browser())
    }

    /// The floating top bar's page, once it exists.
    pub(crate) fn float_top_bar_browser(&self) -> Option<Browser> {
        self.lock()
            .win
            .float_top
            .as_ref()
            .and_then(|f| f.view.browser())
    }

    /// Focus the floating sidebar (its pop-ups ask for focus).
    pub(crate) fn focus_float_sidebar(&self) {
        let handles = self
            .lock()
            .win
            .float_bar
            .as_ref()
            .and_then(|f| Some((f.window.clone()?, f.view.clone())));
        if let Some((window, view)) = handles {
            window.activate();
            view.request_focus();
        }
    }

    /// Move a panel that is out to where it belongs now (the window moved
    /// or changed size).
    pub(crate) fn reposition_float_panels(&self) {
        if self.float_sidebar_shown() {
            self.show_float_sidebar(true);
        }
        if self.float_top_bar_shown() {
            self.show_panel(Panel::TopBar, true);
        }
    }

    /// The hover zones: along the edge of the sidebar's side exactly while
    /// the docked sidebar is hidden, along the top while the top bar hides
    /// itself.
    pub(crate) fn update_edge_zone(&self) {
        // A sidebar the layout does not have at all (the tabs and compact
        // top bar styles) has no floating copy either.
        let absent = self.lock().sidebar_absent;
        let (frame, hidden) = (self.frame_window(), !self.sidebar_visible() && !absent);
        let Some(frame) = frame else { return };
        let auto_hide = {
            let inner = self.lock();
            inner.top_bar_visible && inner.top_bar_auto_hide
        };
        // Made ahead, hidden, so the first hover slides a panel out instead
        // of showing a window still being made. Later: windows may not be
        // made from inside the layout callbacks that call this.
        for (panel, wanted) in [(Panel::Sidebar, hidden), (Panel::TopBar, auto_hide)] {
            if wanted && panel.slot(&mut self.lock()).is_none() {
                Engine::post(Box::new(move || {
                    let engine = Engine::global();
                    if panel.slot(&mut engine.lock()).is_none()
                        && let Some(bounds) = engine.panel_bounds(panel)
                    {
                        engine.create_panel(panel, bounds, false);
                    }
                }));
            }
        }
        let side = self.sidebar_side();
        let width = if self.content_inset() > 0 {
            EDGE
        } else {
            EDGE_OVER_PAGE
        };
        // Not beside the top bar: its ends hold the window's buttons.
        let top = self.top_bar_offset();
        #[cfg(target_os = "windows")]
        {
            crate::win::set_top_zone(
                frame.window_handle(),
                auto_hide.then_some(Self::TOP_BAR_HEIGHT),
            );
            let at = hidden.then_some((width, top, side));
            crate::win::set_edge_zone(frame.window_handle(), at);
        }
        #[cfg(not(target_os = "windows"))]
        let _ = (frame, hidden, side, width, top);
    }

    fn panel_bounds(&self, panel: Panel) -> Option<Rect> {
        match panel {
            Panel::Sidebar => self.float_bounds(),
            // Over the pages' column only: beside the docked sidebar, not
            // across it (#9).
            Panel::TopBar => {
                let b = self.frame_on_screen()?;
                let sidebar = if self.sidebar_visible() {
                    self.sidebar_width()
                } else {
                    0
                };
                Some(Rect {
                    x: match self.sidebar_side() {
                        SidebarSide::Left => b.x + sidebar,
                        SidebarSide::Right => b.x,
                    },
                    width: (b.width - sidebar).max(1),
                    height: Self::TOP_BAR_HEIGHT,
                    ..b
                })
            }
        }
    }

    /// Along the edge of the sidebar's side, the window's height (below the
    /// top bar while it is on), the sidebar's width. Without the frame it
    /// reaches the window's edge, so the thin hover zone there lies under
    /// it and the pointer leaving the zone enters the panel, which hides
    /// when the pointer leaves it.
    fn float_bounds(&self) -> Option<Rect> {
        let b = self.frame_on_screen()?;
        let margin = if self.content_inset() > 0 { MARGIN } else { 0 };
        // Below where the hidden top bar comes out: the two never overlap (#9).
        let hidden_top_bar = if self.top_bar_hides() {
            Self::TOP_BAR_HEIGHT
        } else {
            0
        };
        let top = self.top_bar_offset().max(hidden_top_bar) + margin;
        let width = self.sidebar_width();
        Some(Rect {
            x: match self.sidebar_side() {
                SidebarSide::Left => b.x + margin,
                SidebarSide::Right => b.x + b.width - margin - width,
            },
            y: b.y + top,
            width,
            height: (b.height - top - margin).max(100),
        })
    }

    /// The frame's bounds, cut to its display: a maximized frame reaches
    /// past the screen's edges (by the border Windows adds to it), and a
    /// panel placed at its edge would hang off the screen.
    fn frame_on_screen(&self) -> Option<Rect> {
        let frame = self.frame_window()?;
        let b = frame.bounds();
        let Some(d) = frame.display().map(|d| d.bounds()) else {
            return Some(b);
        };
        Some(clip(&b, &d))
    }

    fn create_panel(&self, panel: Panel, bounds: Rect, shown: bool) {
        let mut client = MagnetiteClient::overlay();
        let mut delegate = FloatViewDelegate::new();
        let Some(view) = browser_view_create(
            Some(&mut client),
            Some(&CefString::from(panel.url())),
            Some(&BrowserSettings {
                background_color: self.lock().win.chrome_color,
                ..Default::default()
            }),
            None,
            None,
            Some(&mut delegate),
        ) else {
            return;
        };
        *panel.slot(&mut self.lock()) = Some(FloatBar {
            window: None,
            view: view.clone(),
            shown,
        });
        let mut wd = FloatWindowDelegate::new(view, bounds, panel);
        window_create_top_level(Some(&mut wd));
    }
}

/// `rect` cut to `bounds`; `rect` as it is when they do not meet.
pub(crate) fn clip(rect: &Rect, bounds: &Rect) -> Rect {
    let x = rect.x.max(bounds.x);
    let y = rect.y.max(bounds.y);
    let right = (rect.x + rect.width).min(bounds.x + bounds.width);
    let bottom = (rect.y + rect.height).min(bounds.y + bounds.height);
    if right <= x || bottom <= y {
        return rect.clone();
    }
    Rect {
        x,
        y,
        width: right - x,
        height: bottom - y,
    }
}

/// The newest slide of each panel; an older one stops at its next step.
static SIDEBAR_SLIDE: AtomicU32 = AtomicU32::new(0);
static TOP_BAR_SLIDE: AtomicU32 = AtomicU32::new(0);

fn slide_counter(panel: Panel) -> &'static AtomicU32 {
    match panel {
        Panel::Sidebar => &SIDEBAR_SLIDE,
        Panel::TopBar => &TOP_BAR_SLIDE,
    }
}

/// How long a slide takes, in milliseconds.
pub const FLOAT_SLIDE_MS: u32 = 120;

/// The panel's share of its size at `t` (0 to 1) of a slide that started
/// at share `from`: ease-out cubic, quick first and settling at the end.
fn slide_share(from: f64, t: f64, show: bool) -> f64 {
    let eased = 1.0 - (1.0 - t.clamp(0.0, 1.0)).powi(3);
    if show {
        from + (1.0 - from) * eased
    } else {
        from * (1.0 - eased)
    }
}

/// The panel's place at share `share` of a slide to `target`.
fn slide_bounds(target: &Rect, grow: Grow, share: f64) -> Rect {
    #[allow(clippy::cast_possible_truncation)]
    let part = |full: i32| ((f64::from(full) * share).round() as i32).max(1);
    match grow {
        Grow::Left => Rect {
            width: part(target.width),
            ..target.clone()
        },
        Grow::Right => {
            let width = part(target.width);
            Rect {
                x: target.x + target.width - width,
                width,
                ..target.clone()
            }
        }
        Grow::Top => Rect {
            height: part(target.height),
            ..target.clone()
        },
    }
}

/// A slide under way.
struct Slide {
    window: Window,
    target: Rect,
    grow: Grow,
    show: bool,
    from: f64,
    started: Instant,
    counter: &'static AtomicU32,
    r#gen: u32,
}

impl Slide {
    /// One frame, then the next one 16 ms later.
    fn step(self) {
        if self.counter.load(Ordering::Relaxed) != self.r#gen {
            return;
        }
        let t = self.started.elapsed().as_secs_f64() * 1000.0 / f64::from(FLOAT_SLIDE_MS);
        if t >= 1.0 {
            #[cfg(target_os = "windows")]
            crate::win::clip_window(self.window.window_handle(), None);
            self.window.set_bounds(Some(&self.target));
            if !self.show {
                self.window.hide();
            }
            return;
        }
        let share = slide_share(self.from, t, self.show);
        // Windows: moved at its full size, cut to the part inside the frame.
        // Resizing it each frame made Chromium lay it out and draw it anew
        // every 16 ms, which it could not keep up with (a jerky slide).
        #[cfg(target_os = "windows")]
        {
            let (bounds, part) = moving_bounds(&self.target, self.grow, share);
            crate::win::clip_window(self.window.window_handle(), Some(part));
            self.window.set_bounds(Some(&bounds));
        }
        #[cfg(not(target_os = "windows"))]
        self.window
            .set_bounds(Some(&slide_bounds(&self.target, self.grow, share)));
        if self.show && self.window.is_visible() == 0 {
            show_quietly(&self.window);
        }
        Engine::post_delayed(Box::new(move || self.step()), 16);
    }
}

#[cfg(test)]
mod tests {
    use super::{Grow, clip, slide_bounds, slide_share};
    use cef::Rect;

    #[test]
    fn a_slide_runs_from_its_start_to_its_end() {
        assert!(slide_share(0.0, 0.0, true).abs() < 1e-9);
        assert!((slide_share(0.0, 1.0, true) - 1.0).abs() < 1e-9);
        assert!((slide_share(1.0, 0.0, false) - 1.0).abs() < 1e-9);
        assert!(slide_share(1.0, 1.0, false).abs() < 1e-9);
        // An interrupted slide resumes from where it was.
        assert!((slide_share(0.4, 0.0, true) - 0.4).abs() < 1e-9);
        // Ease-out: more than half way at half the time.
        assert!(slide_share(0.0, 0.5, true) > 0.5);
    }

    #[test]
    fn a_maximized_frame_is_cut_to_its_display() {
        let frame = Rect {
            x: -8,
            y: -8,
            width: 1936,
            height: 1096,
        };
        let display = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let shown = clip(&frame, &display);
        assert_eq!(
            (shown.x, shown.y, shown.width, shown.height),
            (0, 0, 1920, 1080)
        );
        // On another display entirely: left as it is.
        let apart = Rect {
            x: 3000,
            y: 0,
            width: 800,
            height: 600,
        };
        assert_eq!(clip(&apart, &display).x, 3000);
    }

    #[test]
    fn a_panel_grows_from_its_own_edge() {
        let target = Rect {
            x: 100,
            y: 50,
            width: 200,
            height: 40,
        };
        let left = slide_bounds(&target, Grow::Left, 0.5);
        assert_eq!((left.x, left.width, left.height), (100, 100, 40));
        let right = slide_bounds(&target, Grow::Right, 0.5);
        assert_eq!((right.x, right.width), (200, 100));
        let top = slide_bounds(&target, Grow::Top, 0.5);
        assert_eq!((top.y, top.width, top.height), (50, 200, 20));
    }
}

/// The panel's place at share `share` of a slide to `target` when it moves
/// at its full size: where the window is, and the part of it inside the
/// frame (`[x, y, width, height]` in its own points), the part that shows.
#[cfg(target_os = "windows")]
fn moving_bounds(target: &Rect, grow: Grow, share: f64) -> (Rect, [i32; 4]) {
    let shown = slide_bounds(target, grow, share);
    match grow {
        Grow::Left => {
            let hidden = target.width - shown.width;
            (Rect { x: target.x - hidden, ..target.clone() }, [hidden, 0, shown.width, target.height])
        }
        Grow::Right => {
            let hidden = target.width - shown.width;
            (Rect { x: target.x + hidden, ..target.clone() }, [0, 0, shown.width, target.height])
        }
        Grow::Top => {
            let hidden = target.height - shown.height;
            (Rect { y: target.y - hidden, ..target.clone() }, [0, hidden, target.width, shown.height])
        }
    }
}

/// Show the panel on top without taking the keyboard from the page: hovering
/// is not choosing. A click into the panel focuses it as usual, and the
/// pointer moves over it as over a focused window (hover, pointer-out).
pub(crate) fn show_quietly(window: &Window) {
    window.show();
    window.bring_to_top();
}

wrap_browser_view_delegate! {
    struct FloatViewDelegate {}
    impl ViewDelegate {}
    impl BrowserViewDelegate {
        fn browser_runtime_style(&self) -> RuntimeStyle { RuntimeStyle::ALLOY }
    }
}

wrap_window_delegate! {
    struct FloatWindowDelegate {
        view: BrowserView,
        bounds: Rect,
        panel: Panel,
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
            crate::win::round_panel_corners(window.window_handle());
            let engine = Engine::global();
            let show = {
                let mut inner = engine.lock();
                self.panel.slot(&mut inner).as_mut().map(|f| {
                    f.window = Some(window.clone());
                    f.shown
                })
            };
            if show == Some(true) {
                show_quietly(window);
            }
        }
        fn on_window_destroyed(&self, _window: Option<&mut Window>) {
            *self.panel.slot(&mut Engine::global().lock()) = None;
        }
        fn parent_window(
            &self,
            _window: Option<&mut Window>,
            _is_menu: Option<&mut ::std::os::raw::c_int>,
            _can_activate_menu: Option<&mut ::std::os::raw::c_int>,
        ) -> Option<Window> {
            Engine::global().frame_window()
        }
        fn initial_bounds(&self, _window: Option<&mut Window>) -> Rect { self.bounds.clone() }
        fn is_frameless(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        fn with_standard_window_buttons(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 0 }
        fn can_close(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        // Not key, yet clickable at once: the first press is a real click.
        fn accepts_first_mouse(&self, _window: Option<&mut Window>) -> State { State::ENABLED }
        fn window_runtime_style(&self) -> RuntimeStyle { RuntimeStyle::ALLOY }
    }
}

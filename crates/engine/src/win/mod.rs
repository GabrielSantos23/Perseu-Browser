//! Windows-only window looks: rounded corners through the Desktop Window
//! Manager (DWM) for floating windows, and a window region for pages.

use std::ffi::c_void;
use std::sync::atomic::{AtomicU32, Ordering};

mod default_browser;
mod dividers;
mod edge;
mod hotkey;
mod icon_fetch;
mod layers;
mod running;
mod share;
mod video;
pub(crate) mod webview2;

pub use default_browser::{handles, open_default_apps};
pub use dividers::{DividerKey, set_dividers};
pub use edge::{set_edge_zone, set_top_zone};
pub use hotkey::set_quick_search_hotkey;
pub use layers::{hide_palette_shadow, hide_peek_backdrop, set_focus_ring, shape_palette, show_palette_shadow, show_peek_backdrop};
pub use running::{installer_ready, mark_running};
pub use share::{copy_png, copy_text, mouse_point, save_png, trash};
pub use video::brand_video_window;

#[link(name = "dwmapi")]
unsafe extern "system" {
    fn DwmSetWindowAttribute(
        hwnd: *mut c_void,
        attribute: u32,
        value: *const c_void,
        size: u32,
    ) -> i32;
}

#[link(name = "user32")]
unsafe extern "system" {
    fn SetWindowLongPtrW(hwnd: *mut c_void, index: i32, value: isize) -> isize;
    fn GetWindowRect(hwnd: *mut c_void, rect: *mut [i32; 4]) -> i32;
    fn GetDpiForWindow(hwnd: *mut c_void) -> u32;
    fn SetWindowRgn(hwnd: *mut c_void, region: *mut c_void, redraw: i32) -> i32;
}

#[link(name = "gdi32")]
unsafe extern "system" {
    fn CreateRoundRectRgn(x1: i32, y1: i32, x2: i32, y2: i32, w: i32, h: i32) -> *mut c_void;
    fn CreateRectRgn(x1: i32, y1: i32, x2: i32, y2: i32) -> *mut c_void;
}

const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
const DWMWA_BORDER_COLOR: u32 = 34;
/// Windows 11 only, as `0x00BBGGRR`.
const DWMWA_CAPTION_COLOR: u32 = 35;
const DWMWA_SYSTEMBACKDROP_TYPE: u32 = 38;
/// No backdrop: DWM paints nothing of its own behind the window's content.
const DWMSBT_NONE: u32 = 1;
const DWMWCP_DONOTROUND: u32 = 1;
/// Windows' own radius (8 px); the only other choice is 4 px.
const DWMWCP_ROUND: u32 = 2;
/// Corner radius of a page, in points at 100 % scaling (as on macOS).
const PAGE_RADIUS: i32 = 10;
const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;
/// The line around a floating window, as `0x00BBGGRR`: a grey just lighter
/// than the window, so it shows on a dark page without looking drawn on.
const FLOATING_BORDER: u32 = 0x0036_3636;

/// The colour of the frame around the pages, as `0x00BBGGRR`: what a new
/// page window takes for its own frame (`match_frame`).
static FRAME_COLOR: AtomicU32 = AtomicU32::new(colorref(0xFF1B_1B1E));

/// `0xAARRGGBB` as the `0x00BBGGRR` Windows wants.
const fn colorref(argb: u32) -> u32 {
    ((argb & 0xFF) << 16) | (argb & 0xFF00) | ((argb >> 16) & 0xFF)
}

/// The frame around the pages changed its colour to `argb`: the page
/// windows `pages` and those made from now on follow.
pub fn set_frame_color(argb: u32, pages: impl IntoIterator<Item = cef::sys::cef_window_handle_t>) {
    FRAME_COLOR.store(colorref(argb), Ordering::Relaxed);
    for page in pages {
        match_frame(page);
    }
}

/// Give a page window's own frame the colour of the frame around the pages.
///
/// On Windows 11 a page showed white in its cut-off corners and as a line
/// along its top edge (issue 239). Taken to be the frame the window still
/// has to Windows without a title bar: DWM draws it behind the page, white
/// unless told a colour, and the page's region does not cut it. In the
/// colour around the page it does not show.
fn match_frame(handle: cef::sys::cef_window_handle_t) {
    set(
        handle,
        DWMWA_CAPTION_COLOR,
        FRAME_COLOR.load(Ordering::Relaxed),
    );
}

fn set(handle: cef::sys::cef_window_handle_t, attribute: u32, value: u32) {
    if handle.0.is_null() {
        return;
    }
    // SAFETY: CEF hands us a live HWND; DWM copies the four bytes of `value`
    // during the call. An attribute Windows 10 does not know only fails.
    unsafe {
        DwmSetWindowAttribute(
            handle.0.cast(),
            attribute,
            (&raw const value).cast(),
            u32::BITS / 8,
        );
    }
}

/// Give a frameless window rounded corners, so it floats inside the frame
/// (the counterpart of `mac::round_window_corners`).
///
/// A floating window (`shadow`: palette, mini window, sidebar over the page)
/// is rounded by DWM: Windows 11 only and at its own radius, with a line
/// around it; DWM adds a shadow to such windows itself. A page gets no
/// shadow: it would darken the chrome around the page, more so while the
/// page is the active window. So a page is cut round with a window region
/// instead (`clip_page`), which DWM neither rounds nor shades.
///
/// The region cuts what Chromium draws, but not the backdrop Windows 11
/// fills such a window with first (light or dark grey, as the system's
/// appearance): in the corners that backdrop would show instead of the
/// frame, so a page has none.
pub fn round_window_corners(handle: cef::sys::cef_window_handle_t, shadow: bool) {
    if shadow {
        set(handle, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
        set(handle, DWMWA_BORDER_COLOR, FLOATING_BORDER);
    } else {
        set(handle, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND);
        set(handle, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE);
        match_frame(handle);
        set(handle, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE);
        clip_page(handle, PAGE_RADIUS);
    }
}

/// A floating panel (the sidebar or top bar out over the pages): rounded
/// as `round_window_corners` rounds it, without the line around it, which
/// follows the window's whole rectangle, not the part a slide shows
/// (`clip_window`), and so showed outside the frame.
pub fn round_panel_corners(handle: cef::sys::cef_window_handle_t) {
    set(handle, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
    set(handle, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE);
}

/// The index of a window's owner for `SetWindowLongPtrW`.
const GWLP_HWNDPARENT: i32 = -8;

/// Make the page window `child` a window of the frame `frame`, as the
/// pages made for tabs are from the start (the counterpart of
/// `mac::attach_child`). A mini window is nobody's; turned into a tab it
/// must go with the frame: minimised with it, above it, and without a
/// button of its own in the taskbar.
pub fn attach_child(frame: cef::sys::cef_window_handle_t, child: cef::sys::cef_window_handle_t) {
    if frame.0.is_null() || child.0.is_null() {
        return;
    }
    // SAFETY: two live windows of this process; Windows only notes the owner.
    unsafe { SetWindowLongPtrW(child.0.cast(), GWLP_HWNDPARENT, frame.0 as isize) };
}

/// Whether a mouse button is held down now: a click is under way.
pub fn mouse_button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
    };
    // SAFETY: a plain query.
    [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON]
        .iter()
        .any(|k| unsafe { GetAsyncKeyState(i32::from(k.0)) } < 0)
}

/// The window in front is another program's, or the frame `frame` after a
/// click (`clicked`: into its sidebar or top bar): the switches that close a
/// palette (`Some(true)`). The frame also comes forward while the pointer is
/// over a link of a page (#3), and other windows of ours (a page, a float
/// bar) do too; neither counts. `None`: not known yet, ask again shortly. An
/// unseen window is in front: none, or one of Windows' shell (its task
/// switcher's took the front as the pointer went over a link, #3), which an
/// Alt+Tab passes through on its way to the program it ends at.
pub fn foreground_is_away(frame: Option<cef::sys::cef_window_handle_t>, clicked: bool) -> Option<bool> {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId, IsWindowVisible,
    };
    let mut process = 0u32;
    // SAFETY: plain queries; the window in front may be none or gone (then 0).
    let front = unsafe { GetForegroundWindow() };
    if front.0.is_null() || !unsafe { IsWindowVisible(front) }.as_bool() {
        crate::trace(&format!("overlay: unseen window in front {:?}", front.0));
        return None;
    }
    unsafe { GetWindowThreadProcessId(front, Some(&raw mut process)) };
    crate::trace(&format!(
        "overlay: window in front {:?} of process {process}",
        front.0
    ));
    Some(process != std::process::id() || (clicked && frame.is_some_and(|f| f.0.cast() == front.0)))
}

/// Make the top-level window around `handle` see-through, or show it again.
/// See-through rather than hidden: Chromium shows a window it made by itself
/// after this is called, and an invisible window stays invisible then.
pub fn set_window_shown(handle: cef::sys::cef_window_handle_t, shown: bool) {
    use windows::Win32::Foundation::{COLORREF, HWND};
    use windows::Win32::UI::WindowsAndMessaging::{
        GA_ROOT, GWL_EXSTYLE, GetAncestor, GetWindowLongPtrW, LWA_ALPHA,
        SetLayeredWindowAttributes, WS_EX_LAYERED,
    };
    if handle.0.is_null() {
        return;
    }
    // SAFETY: a window of this process that may be gone (then all fail).
    unsafe {
        let root = GetAncestor(HWND(handle.0.cast()), GA_ROOT);
        if root.0.is_null() {
            return;
        }
        let style = GetWindowLongPtrW(root, GWL_EXSTYLE);
        let layered = isize::try_from(WS_EX_LAYERED.0).unwrap_or(0);
        if shown {
            windows::Win32::UI::WindowsAndMessaging::SetWindowLongPtrW(
                root,
                GWL_EXSTYLE,
                style & !layered,
            );
        } else {
            windows::Win32::UI::WindowsAndMessaging::SetWindowLongPtrW(
                root,
                GWL_EXSTYLE,
                style | layered,
            );
            let _ = SetLayeredWindowAttributes(root, COLORREF(0), 0, LWA_ALPHA);
        }
    }
}

/// The scaling of the screen window `handle` is on: pixels per point.
pub fn scale_of(handle: cef::sys::cef_window_handle_t) -> f64 {
    // SAFETY: a plain query; a window that is gone gives 0.
    let dpi = unsafe { GetDpiForWindow(handle.0.cast()) };
    f64::from(dpi.max(96)) / 96.0
}

/// Put our window `window` right above the page window `page` in the
/// stacking order, below whatever else of ours is above that page (the
/// floating sidebar or top bar, the windows that watch the edges).
pub fn place_above(window: cef::sys::cef_window_handle_t, page: cef::sys::cef_window_handle_t) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GW_HWNDPREV, GetWindow, HWND_TOP, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
        SetWindowPos,
    };
    if window.0.is_null() || page.0.is_null() {
        return;
    }
    let (window, page) = (HWND(window.0.cast()), HWND(page.0.cast()));
    // SAFETY: windows of this process, or gone (then the calls fail).
    unsafe {
        let above = GetWindow(page, GW_HWNDPREV).unwrap_or_default();
        if above == window {
            return;
        }
        let after = if above.0.is_null() { HWND_TOP } else { above };
        let _ = SetWindowPos(window, Some(after), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
    }
}

/// Show only `part` of our window `handle` (`[x, y, width, height]` in its
/// own points), or all of it again (`None`).
pub fn clip_window(handle: cef::sys::cef_window_handle_t, part: Option<[i32; 4]>) {
    if handle.0.is_null() {
        return;
    }
    let hwnd = handle.0.cast::<c_void>();
    // SAFETY: our own live window; the system owns the region once set.
    unsafe {
        match part {
            None => {
                SetWindowRgn(hwnd, std::ptr::null_mut(), 1);
            }
            Some([x, y, w, h]) => {
                let scale = scale_of(handle);
                #[allow(clippy::cast_possible_truncation)] // pixels of a window
                let px = |v: i32| (f64::from(v) * scale).round() as i32;
                let region = CreateRectRgn(px(x), px(y), px(x + w), px(y + h));
                if !region.is_null() {
                    SetWindowRgn(hwnd, region, 1);
                }
            }
        }
    }
}

/// Move the window `handle` with the pointer while its left button is
/// held, as a press on its title bar does. Moved here, step by step: the
/// press began in another window (the floating sidebar or top bar), which
/// Windows' own move from a title bar does not take over. A maximized
/// window is restored first, under the pointer by the middle of its top.
pub fn drag_window(handle: cef::sys::cef_window_handle_t) {
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowRect, IsZoomed, SW_RESTORE, ShowWindow};
    // One drag at a time: a second ask for the same press does nothing.
    if handle.0.is_null() || !mouse_button_down() || DRAGGING.swap(true, Ordering::Relaxed) {
        return;
    }
    let hwnd = HWND(handle.0.cast());
    let mut at = POINT::default();
    let mut rect = RECT::default();
    // SAFETY: our own window; plain queries and a restore.
    let offset = unsafe {
        let zoomed = IsZoomed(hwnd).as_bool();
        if zoomed {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        (GetCursorPos(&raw mut at).is_ok() && GetWindowRect(hwnd, &raw mut rect).is_ok()).then(|| {
            if zoomed {
                ((rect.right - rect.left) / 2, 16)
            } else {
                (at.x - rect.left, at.y - rect.top)
            }
        })
    };
    match offset {
        Some(offset) => drag_step(hwnd.0 as isize, offset),
        None => DRAGGING.store(false, Ordering::Relaxed),
    }
}

/// A window is being moved with the pointer (`drag_window`).
static DRAGGING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// One step of `drag_window`: the window under the pointer, `offset` from
/// its top left corner, then the next step while the button is held. The
/// windows it owns (the pages, the floating bars) move in the same step:
/// moved after it, they trailed a step behind (a flicker).
fn drag_step(hwnd: isize, offset: (i32, i32)) {
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{
        BeginDeferWindowPos, DeferWindowPos, EndDeferWindowPos, GetCursorPos, GetWindowRect,
        SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER, SetWindowPos,
    };
    if !mouse_button_down() {
        DRAGGING.store(false, Ordering::Relaxed);
        return;
    }
    let frame = HWND(hwnd as *mut c_void);
    let mut at = POINT::default();
    let mut rect = RECT::default();
    // SAFETY: windows of this process, or gone (then the calls fail).
    unsafe {
        if GetCursorPos(&raw mut at).is_ok() && GetWindowRect(frame, &raw mut rect).is_ok() {
            let (dx, dy) = (at.x - offset.0 - rect.left, at.y - offset.1 - rect.top);
            if dx != 0 || dy != 0 {
                let windows: Vec<HWND> = std::iter::once(frame).chain(owned_windows(frame)).collect();
                let flags = SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
                let mut moved = false;
                if let Ok(mut batch) = BeginDeferWindowPos(i32::try_from(windows.len()).unwrap_or(1)) {
                    let mut whole = true;
                    for &w in &windows {
                        let mut r = RECT::default();
                        if GetWindowRect(w, &raw mut r).is_err() {
                            continue;
                        }
                        match DeferWindowPos(batch, w, None, r.left + dx, r.top + dy, 0, 0, flags) {
                            Ok(next) => batch = next,
                            Err(e) => {
                                crate::trace(&format!("drag: a window would not move with the frame: {e}"));
                                whole = false;
                                break;
                            }
                        }
                    }
                    moved = whole && EndDeferWindowPos(batch).is_ok();
                }
                // One by one when they will not move together: the frame
                // first, its windows follow it (`on_window_bounds_changed`).
                if !moved {
                    let _ = SetWindowPos(frame, None, rect.left + dx, rect.top + dy, 0, 0, flags);
                }
            }
        }
    }
    crate::engine::Engine::post_delayed(Box::new(move || drag_step(hwnd, offset)), 8);
}

/// The visible windows `owner` owns: its pages, floating bars and layers.
fn owned_windows(owner: windows::Win32::Foundation::HWND) -> Vec<windows::Win32::Foundation::HWND> {
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GW_OWNER, GetWindow, IsWindowVisible};
    struct Found {
        owner: HWND,
        windows: Vec<HWND>,
    }
    unsafe extern "system" fn each(hwnd: HWND, data: LPARAM) -> windows::core::BOOL {
        // SAFETY: `data` is the `Found` below, alive for the whole enumeration.
        let found = unsafe { &mut *(data.0 as *mut Found) };
        // SAFETY: plain queries of a window that exists while enumerated.
        let owned = unsafe { GetWindow(hwnd, GW_OWNER) }.is_ok_and(|o| o == found.owner);
        if owned && unsafe { IsWindowVisible(hwnd) }.as_bool() {
            found.windows.push(hwnd);
        }
        true.into()
    }
    let mut found = Found { owner, windows: Vec::new() };
    // SAFETY: the callback only reads windows and writes into `found`.
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM((&raw mut found) as isize));
    }
    found.windows
}

/// A frameless window that stays a plain rectangle (the device bar above a
/// page): Windows 11 would round it and draw a line around it.
pub fn square_window(handle: cef::sys::cef_window_handle_t) {
    set(handle, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND);
    set(handle, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE);
}

/// Cut a page's window to a rounded rectangle of its present size, its
/// corners of `radius` points at 100 % scaling; 0 leaves it whole. The
/// region does not follow the window: call again after every resize.
pub fn clip_page(handle: cef::sys::cef_window_handle_t, radius: i32) {
    if handle.0.is_null() {
        return;
    }
    let hwnd = handle.0.cast::<c_void>();
    let mut rect = [0i32; 4];
    // SAFETY: CEF hands us a live HWND; `rect` is the four `i32` of a RECT.
    // The system owns the region once `SetWindowRgn` took it.
    unsafe {
        if GetWindowRect(hwnd, &raw mut rect) == 0 {
            return;
        }
        let (width, height) = (rect[2] - rect[0], rect[3] - rect[1]);
        let dpi = i32::try_from(GetDpiForWindow(hwnd)).unwrap_or(96).max(96);
        let diameter = 2 * radius * dpi / 96;
        if diameter == 0 {
            SetWindowRgn(hwnd, std::ptr::null_mut(), 1);
        } else {
            // The region's right and bottom edges are exclusive, and a
            // round rectangle's are drawn one pixel inside them.
            let region = CreateRoundRectRgn(0, 0, width + 1, height + 1, diameter, diameter);
            if !region.is_null() {
                SetWindowRgn(hwnd, region, 1);
            }
        }
    }
    // The outline of a split's focused page is a window of its own.
    layers::follow_ring(hwnd);
}

#[cfg(test)]
mod tests {
    use super::colorref;

    #[test]
    fn a_colour_turns_into_blue_green_red_without_alpha() {
        assert_eq!(colorref(0xFF11_2233), 0x0033_2211);
    }
}

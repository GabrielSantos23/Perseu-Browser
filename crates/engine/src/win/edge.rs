//! The hover zone along the frame's edge on the sidebar's side that slides
//! the floating sidebar out while the docked one is hidden (`floatbar.rs`).
//!
//! macOS puts an invisible window with a tracking area there. Here a timer
//! on the UI thread looks where the pointer is: nothing sits in front of the
//! frame's edge, so its resize border keeps working.

use std::cell::Cell;
use std::ffi::c_void;

use crate::SidebarSide;
use crate::engine::Engine;

type Hwnd = *mut c_void;

type TimerProc = unsafe extern "system" fn(hwnd: Hwnd, message: u32, id: usize, time: u32);

#[link(name = "user32")]
unsafe extern "system" {
    fn SetTimer(hwnd: Hwnd, id: usize, milliseconds: u32, callback: TimerProc) -> usize;
    fn GetCursorPos(point: *mut [i32; 2]) -> i32;
    fn GetClientRect(hwnd: Hwnd, rect: *mut [i32; 4]) -> i32;
    fn ClientToScreen(hwnd: Hwnd, point: *mut [i32; 2]) -> i32;
    fn GetDpiForWindow(hwnd: Hwnd) -> u32;
    fn IsWindowVisible(hwnd: Hwnd) -> i32;
    fn IsIconic(hwnd: Hwnd) -> i32;
    fn GetForegroundWindow() -> Hwnd;
    fn GetWindowThreadProcessId(hwnd: Hwnd, process: *mut u32) -> u32;
    fn MonitorFromWindow(hwnd: Hwnd, flags: u32) -> *mut c_void;
    fn GetMonitorInfoW(monitor: *mut c_void, info: *mut MonitorInfo) -> i32;
}

/// `MONITORINFO`: its size, the monitor's rectangle, its work area, flags.
#[repr(C)]
struct MonitorInfo {
    size: u32,
    monitor: [i32; 4],
    work: [i32; 4],
    flags: u32,
}

/// `MONITOR_DEFAULTTONEAREST`.
const NEAREST: u32 = 2;

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetCurrentProcessId() -> u32;
}

/// How often the pointer is looked at: quick enough to feel immediate.
const EVERY_MS: u32 = 30;

/// The zone: the frame's window, the zone's width and distance from the
/// frame's top in points at 100 % scaling, and the frame's edge it is at.
#[derive(Clone, Copy)]
struct Zone {
    frame: isize,
    width: i32,
    top: i32,
    side: SidebarSide,
}

thread_local! {
    static ZONE: Cell<Option<Zone>> = const { Cell::new(None) };
    /// The pointer was in the zone at the last look: the sidebar slides out
    /// when the pointer comes in, not for as long as it stays.
    static INSIDE: Cell<bool> = const { Cell::new(false) };
    static TIMER: Cell<bool> = const { Cell::new(false) };
    /// The auto-hidden top bar's frame and the bar's height in points
    /// (`set_top_zone`).
    static TOP: Cell<Option<(isize, i32)>> = const { Cell::new(None) };
}

/// Points below the bar the pointer may stray before the bar hides.
const TOP_SLACK: i32 = 12;
/// The top zone's depth inside the frame while the bar is hidden, in points.
const TOP_ZONE: i32 = 4;

/// Watch the top edge of frame `frame` for an auto-hidden top bar of
/// `Some(height)` points, or stop (`None`).
pub fn set_top_zone(frame: cef::sys::cef_window_handle_t, height: Option<i32>) {
    let frame = frame.0 as isize;
    TOP.set(height.filter(|_| frame != 0).map(|h| (frame, h)));
    if TOP.get().is_some() {
        start_timer();
    }
}

fn start_timer() {
    if !TIMER.replace(true) {
        // SAFETY: a timer of this thread without a window: Windows calls
        // `look` from this thread's message loop. It runs for the life of
        // the process and does nothing while there is no zone.
        unsafe { SetTimer(std::ptr::null_mut(), 0, EVERY_MS, look) };
    }
}

/// Watch the edge of the frame `frame` at `side`, `width` points wide and
/// from `top` points below the frame's top edge down
/// (`Some((width, top, side))`), or stop watching (`None`).
pub fn set_edge_zone(frame: cef::sys::cef_window_handle_t, zone: Option<(i32, i32, SidebarSide)>) {
    let frame = frame.0 as isize;
    ZONE.set(zone.filter(|_| frame != 0).map(|(width, top, side)| Zone {
        frame,
        width,
        top,
        side,
    }));
    if ZONE.get().is_none() {
        INSIDE.set(false);
        return;
    }
    start_timer();
}

unsafe extern "system" fn look(_hwnd: Hwnd, _message: u32, _id: usize, _time: u32) {
    if let Some((frame, height)) = TOP.get() {
        // The engine's own state: it keeps the bar out while a pop-up is open.
        let revealed = Engine::global().lock().top_bar_revealed;
        let wanted = pointer(frame as Hwnd).is_some_and(|(at, rect, dpi)| {
            let across = (rect[0]..rect[2]).contains(&at[0]);
            let below_top = at[1] - rect[1];
            let reach = if revealed {
                (height + TOP_SLACK) * dpi / 96
            } else {
                TOP_ZONE * dpi / 96
            };
            across && (0..reach.max(1)).contains(&below_top)
        });
        if wanted != revealed {
            Engine::post(Box::new(move || Engine::global().reveal_top_bar(wanted)));
        }
    }
    let Some(zone) = ZONE.get() else { return };
    let inside = pointer_in(zone);
    if inside && !INSIDE.replace(inside) {
        // Not from inside the timer's callback: windows may be created.
        Engine::post(Box::new(|| Engine::global().slide_float_sidebar(true)));
    }
    INSIDE.set(inside);
}

/// Whether the pointer is in `zone` of a frame that is on screen and whose
/// program is the one in front (another program's window may cover it).
/// Measured from the frame's client area, the part that shows: the window
/// rectangle of a maximized frame reaches past the screen's edges by the
/// width of the border Windows adds to it, where the pointer cannot go.
fn pointer_in(zone: Zone) -> bool {
    let Some((at, rect, dpi)) = pointer(zone.frame as Hwnd) else {
        return false;
    };
    in_zone(
        at,
        rect,
        zone.width * dpi / 96,
        zone.top * dpi / 96,
        zone.side,
    )
}

/// The pointer, the client area of `frame` on screen and its dpi, if the
/// frame is on screen and its program is the one in front.
fn pointer(frame: Hwnd) -> Option<([i32; 2], [i32; 4], i32)> {
    let (mut at, mut client, mut origin, mut process) = ([0i32; 2], [0i32; 4], [0i32; 2], 0u32);
    // SAFETY: plain queries; `at` and `origin` are POINTs, `client` a RECT.
    let dpi = unsafe {
        if IsWindowVisible(frame) == 0
            || IsIconic(frame) != 0
            || GetCursorPos(&raw mut at) == 0
            || GetClientRect(frame, &raw mut client) == 0
            || ClientToScreen(frame, &raw mut origin) == 0
        {
            return None;
        }
        GetWindowThreadProcessId(GetForegroundWindow(), &raw mut process);
        if process != GetCurrentProcessId() {
            return None;
        }
        i32::try_from(GetDpiForWindow(frame)).unwrap_or(96).max(96)
    };
    let rect = [
        origin[0],
        origin[1],
        origin[0] + client[2],
        origin[1] + client[3],
    ];
    Some((at, on_screen(frame, rect), dpi))
}

/// The part of `rect`, a frame's on screen, that its monitor shows: a
/// maximized frame reaches past the screen's edges by the border Windows
/// adds to it, where the pointer cannot go, so zones measured from its own
/// edges would lie mostly off screen.
fn on_screen(frame: Hwnd, rect: [i32; 4]) -> [i32; 4] {
    let mut info = MonitorInfo {
        size: u32::try_from(std::mem::size_of::<MonitorInfo>()).unwrap_or(40),
        monitor: [0; 4],
        work: [0; 4],
        flags: 0,
    };
    // SAFETY: plain queries; `info` is a MONITORINFO with its size set.
    let found = unsafe {
        let monitor = MonitorFromWindow(frame, NEAREST);
        !monitor.is_null() && GetMonitorInfoW(monitor, &raw mut info) != 0
    };
    if found {
        clip(rect, info.monitor)
    } else {
        rect
    }
}

/// `rect` cut to `bounds` (both left, top, right, bottom).
fn clip(rect: [i32; 4], bounds: [i32; 4]) -> [i32; 4] {
    [
        rect[0].max(bounds[0]),
        rect[1].max(bounds[1]),
        rect[2].min(bounds[2]),
        rect[3].min(bounds[3]),
    ]
}

/// Whether the point `at` is in the strip `width` pixels wide along the
/// edge at `side` of `rect` (left, top, right, bottom), from `top` pixels
/// below its top edge down.
fn in_zone(at: [i32; 2], rect: [i32; 4], width: i32, top: i32, side: SidebarSide) -> bool {
    let across = match side {
        SidebarSide::Left => rect[0]..rect[0] + width,
        SidebarSide::Right => rect[2] - width..rect[2],
    };
    across.contains(&at[0]) && (rect[1] + top..rect[3]).contains(&at[1])
}

#[cfg(test)]
mod tests {
    use super::{clip, in_zone};
    use crate::SidebarSide::{Left, Right};

    #[test]
    fn the_zone_is_the_left_edge_below_the_top_row() {
        let frame = [100, 50, 900, 650];
        assert!(in_zone([100, 300], frame, 8, 40, Left));
        assert!(in_zone([107, 649], frame, 8, 40, Left));
        // Beside it, above it, below the frame, left of the frame.
        assert!(!in_zone([108, 300], frame, 8, 40, Left));
        assert!(!in_zone([100, 89], frame, 8, 40, Left));
        assert!(!in_zone([100, 650], frame, 8, 40, Left));
        assert!(!in_zone([99, 300], frame, 8, 40, Left));
    }

    #[test]
    fn a_maximized_frame_counts_from_the_screen_edges() {
        // Maximized, the frame reaches 8 px past a 1920 x 1080 screen.
        let shown = clip([-8, -8, 1928, 1088], [0, 0, 1920, 1080]);
        assert_eq!(shown, [0, 0, 1920, 1080]);
        assert!(in_zone([11, 300], shown, 12, 0, Left));
        assert!(in_zone([1908, 300], shown, 12, 0, Right));
        // A window inside the screen keeps its own edges.
        assert_eq!(
            clip([100, 50, 900, 650], [0, 0, 1920, 1080]),
            [100, 50, 900, 650]
        );
    }

    #[test]
    fn with_the_sidebar_on_the_right_the_zone_is_the_right_edge() {
        let frame = [100, 50, 900, 650];
        assert!(in_zone([892, 300], frame, 8, 40, Right));
        assert!(in_zone([899, 649], frame, 8, 40, Right));
        // Beside it, right of the frame, the left edge.
        assert!(!in_zone([891, 300], frame, 8, 40, Right));
        assert!(!in_zone([900, 300], frame, 8, 40, Right));
        assert!(!in_zone([100, 300], frame, 8, 40, Right));
    }
}

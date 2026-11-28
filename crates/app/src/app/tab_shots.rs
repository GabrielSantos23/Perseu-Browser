//! The last picture of each tab, taken while it is in front: shown in the
//! tab's preview beside the sidebar and, blurred, over its page while that
//! loads again (after a restart, or after the tab was unloaded). A tab out
//! of sight is a hidden window that Chromium draws nothing of, so the
//! pictures are taken while a tab is in front: when the pointer rests on a
//! tab row, and once a minute. Kept in `<data-dir>/tab-shots`, one JPEG per
//! tab; never for the private space; gone with the tab.

use std::path::PathBuf;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as B64;
use magnetite_engine::{ContentId, Engine};

use super::MagnetiteApp;
use crate::lock;

/// The address the cover over a loading page shows (`Loading.tsx`).
const COVER_URL: &str = "magnetite://ui/loading";
/// The longest a cover stays, should the page never say it has loaded.
const COVER_MS: i64 = 15_000;
/// How often the cover is put above the page again while it shows.
const RAISE_MS: i64 = 120;
/// The longest the fade into the page may take before the cover just goes.
const REVEAL_MS: i64 = 1500;
/// How often a loaded page is asked whether it is done drawing.
const POLL_MS: i64 = 400;
/// What the page answers: its document, the pictures in view and the fonts
/// are all in, and how tall it is (still while it stops changing).
const SETTLED_JS: &str = "(() => { const inView = [...document.images].filter(i => i.getBoundingClientRect().top < innerHeight); return [document.readyState === 'complete' && inView.every(i => i.complete) && document.fonts.status === 'loaded', document.documentElement.scrollHeight]; })()";
/// The least a cover shows, so it never just flashes.
const MIN_COVER: std::time::Duration = std::time::Duration::from_millis(1200);

/// A tab id fit to be a file name: ids are letters, digits and dashes.
fn safe(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

impl MagnetiteApp {
    fn shots_dir(&self) -> PathBuf {
        self.with_state(|s| s.data_dir().join("tab-shots"))
    }

    /// Picture the tab in front, unless it is in the private space.
    pub(super) fn remember_front_shot(&self, engine: &Engine) {
        let front = self.with_state(|s| {
            let id = s.active_tab_id()?.to_string();
            let (space, _) = s.find_tab(&id)?;
            let private =
                space.is_some_and(|sp| s.private_space.as_deref() == Some(sp.id.as_str()));
            let content = s.runtime.get(&id)?.content?;
            (!private && safe(&id)).then_some((id, content))
        });
        let Some((id, content)) = front else {
            return;
        };
        let dir = self.shots_dir();
        engine.snapshot_page(
            content,
            Box::new(move |image| {
                let bytes = image
                    .as_deref()
                    .and_then(|i| i.strip_prefix("data:image/jpeg;base64,"))
                    .and_then(|b| B64.decode(b).ok());
                if let Some(bytes) = bytes
                    && std::fs::create_dir_all(&dir).is_ok()
                {
                    let _ = std::fs::write(dir.join(format!("{id}.jpg")), bytes);
                }
            }),
        );
    }

    /// Tab `id`'s last picture, as a data URL.
    pub(super) fn tab_shot(&self, id: &str) -> Option<String> {
        if !safe(id) {
            return None;
        }
        let bytes = std::fs::read(self.shots_dir().join(format!("{id}.jpg"))).ok()?;
        Some(format!("data:image/jpeg;base64,{}", B64.encode(bytes)))
    }

    /// The pictures of tabs that are gone from the sidebar (closed, archived)
    /// go too.
    pub(super) fn forget_old_shots(&self) {
        let Ok(entries) = std::fs::read_dir(self.shots_dir()) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let gone = path
                .file_stem()
                .and_then(|s| s.to_str())
                .is_some_and(|id| self.with_state(|s| s.find_tab(id).is_none()));
            if gone {
                let _ = std::fs::remove_file(path);
            }
        }
    }

    /// Page `content` was made for the tab in front: while it loads, its
    /// picture covers it (when there is one and no palette is open).
    pub(super) fn cover_loading(&self, engine: &Engine, content: ContentId) {
        let tab = self.with_state(|s| {
            let tab = s.content_to_tab.get(&content)?.clone();
            (s.active_tab_id() == Some(tab.as_str())).then_some(tab)
        });
        let Some(tab) = tab.filter(|t| self.tab_shot(t).is_some()) else {
            return;
        };
        if engine.overlay_open() || !engine.open_cover(content, &format!("{COVER_URL}?tab={tab}")) {
            return;
        }
        // A page already loading (a tab switched to mid-load) has begun.
        let loading = self.with_state(|s| s.runtime.get(&tab).is_some_and(|r| r.loading));
        *lock(&self.covering) = Some((content, loading, std::time::Instant::now()));
        *lock(&self.cover_reveal) = None;
        Self::keep_cover_on_top(content);
        Engine::post_delayed(
            Box::new(move || {
                if let Some(app) = super::global() {
                    app.uncover(Engine::global(), content);
                }
            }),
            COVER_MS,
        );
    }

    /// The tab in front changed: a cover over another tab's page goes, and
    /// the new tab's page, should it still be loading, gets its own.
    pub(super) fn cover_front(&self, engine: &Engine) {
        let front = self.with_state(|s| {
            let rt = s.runtime.get(s.active_tab_id()?)?;
            Some((rt.content?, rt.loading))
        });
        let covered = lock(&self.covering).map(|(c, _, _)| c);
        if let Some(c) = covered
            && front.map(|(f, _)| f) != Some(c)
        {
            self.uncover(engine, c);
        }
        if let Some((content, true)) = front
            && covered != Some(content)
        {
            self.cover_loading(engine, content);
        }
    }

    /// The page comes forward as it shows and loads, over the cover: the
    /// cover is put back above it until it goes.
    fn keep_cover_on_top(content: ContentId) {
        Engine::post_delayed(
            Box::new(move || {
                let Some(app) = super::global() else { return };
                if lock(&app.covering).is_some_and(|(c, _, _)| c == content) {
                    // Another tab came to the front some other way (closing
                    // this one, a space switch): the cover is not its page's.
                    let front = app.with_state(|s| s.runtime.get(s.active_tab_id()?)?.content);
                    if front != Some(content) {
                        return app.uncover(Engine::global(), content);
                    }
                    Engine::global().raise_cover(content);
                    Self::keep_cover_on_top(content);
                }
            }),
            RAISE_MS,
        );
    }

    /// Page `content` started (`loading`) or stopped loading. Its cover goes
    /// once a load that began has ended and the page stays loaded a moment:
    /// Chromium also says "not loading" for a page just made, before its
    /// load begins.
    pub(super) fn cover_load_changed(&self, content: ContentId, loading: bool) {
        let begun = {
            let mut covering = lock(&self.covering);
            match covering.as_mut() {
                Some((c, begun, _)) if *c == content => {
                    *begun |= loading;
                    *begun
                }
                _ => return,
            }
        };
        if loading || !begun {
            return;
        }
        // The load's end is not the page's: it goes on drawing pictures and
        // scripts, so it is asked until it says it is done.
        Self::poll_settled(content, None);
    }

    /// Ask page `content` whether it is done drawing; the cover goes once it
    /// is, and its height did not change since the last answer (`was`).
    /// Stops when a new load begins: its end asks again.
    fn poll_settled(content: ContentId, was: Option<i64>) {
        Engine::post_delayed(
            Box::new(move || {
                let Some(app) = super::global() else { return };
                let covered = lock(&app.covering).is_some_and(|(c, _, _)| c == content);
                let loading = app.with_state(|s| {
                    let tab = s.content_to_tab.get(&content)?;
                    s.runtime.get(tab).map(|r| r.loading)
                });
                if !covered || loading == Some(true) {
                    return;
                }
                let params = serde_json::json!({ "expression": SETTLED_JS, "returnByValue": true });
                Engine::global().devtools(
                    content,
                    "Runtime.evaluate",
                    &params,
                    Box::new(move |reply| {
                        let answer = reply.ok().map(|r| r["result"]["value"].clone());
                        let done = answer.as_ref().and_then(|a| a[0].as_bool());
                        let height = answer.as_ref().and_then(|a| a[1].as_i64());
                        let Some(app) = super::global() else { return };
                        match (done, height) {
                            (Some(true), Some(h)) if was == Some(h) => {
                                app.uncover_after_min(content);
                            }
                            (Some(_), Some(h)) => Self::poll_settled(content, Some(h)),
                            // The page cannot be asked: no reason to keep the cover.
                            _ => app.uncover_after_min(content),
                        }
                    }),
                );
            }),
            POLL_MS,
        );
    }

    /// Once the cover has shown `MIN_COVER`: the page as it is now, sharp,
    /// for the cover to fade into before it goes (`cover_done`).
    fn uncover_after_min(&self, content: ContentId) {
        let shown =
            lock(&self.covering).and_then(|(c, _, at)| (c == content).then(|| at.elapsed()));
        let Some(shown) = shown else { return };
        let left = i64::try_from(MIN_COVER.saturating_sub(shown).as_millis()).unwrap_or(0);
        Engine::post_delayed(
            Box::new(move || {
                Engine::global().snapshot_page(
                    content,
                    Box::new(move |image| {
                        let Some(app) = super::global() else { return };
                        let Some(image) = image else {
                            return app.uncover(Engine::global(), content);
                        };
                        *lock(&app.cover_reveal) = Some(image);
                        // Should the cover never say its fade is done.
                        Engine::post_delayed(
                            Box::new(move || {
                                if let Some(app) = super::global() {
                                    app.uncover(Engine::global(), content);
                                }
                            }),
                            REVEAL_MS,
                        );
                    }),
                );
            }),
            left,
        );
    }

    /// What the cover shows next: the page's sharp picture once it is done.
    pub(super) fn cover_state(&self) -> Option<String> {
        lock(&self.cover_reveal).clone()
    }

    /// The cover faded into the page: it goes.
    pub(super) fn cover_done(&self, engine: &Engine) {
        let content = lock(&self.covering).map(|(c, _, _)| c);
        if let Some(content) = content {
            self.uncover(engine, content);
        }
    }

    /// Page `content` is gone, or its cover's time is up: the cover goes.
    pub(super) fn uncover(&self, engine: &Engine, content: ContentId) {
        let mut covering = lock(&self.covering);
        if covering.is_some_and(|(c, _, _)| c == content) {
            *covering = None;
            *lock(&self.cover_reveal) = None;
            engine.close_overlay_showing(COVER_URL);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::safe;

    #[test]
    fn only_plain_ids_become_file_names() {
        assert!(safe("6b097dfb-5055"));
        assert!(!safe(""));
        assert!(!safe("../state"));
        assert!(!safe("a/b"));
        assert!(!safe(&"x".repeat(65)));
    }
}

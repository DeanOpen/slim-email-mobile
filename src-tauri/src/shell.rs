//! The mail engine's life on a phone: one for the whole process, however often
//! Android makes a new window, and gone for good when everything is erased.

use crate::keys::{Keys, NoKey};
use comail_api::session::{Host, Session};
use comail_core::accounts::credentials::Credentials;
use comail_core::config::Paths;
use comail_core::db::DbOptions;
use comail_core::oauth::loopback::Loopback;
use comail_core::{Core, CoreOptions, OpenUrl};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::{watch, Mutex};

/// Whole messages of this many days are kept on the phone. Older ones come from
/// the server when they are opened.
const BODY_DAYS: i64 = 90;
/// While this is in the data folder's place, nothing else there counts.
const ERASING: &str = "erasing";

pub type Emit = Arc<dyn Fn(&str, Value) + Send + Sync>;
type Reply = Result<String, String>;

#[derive(Clone)]
enum Phase {
    Starting,
    Ready(Arc<Session>),
    Failed(&'static str),
}

pub struct Shell {
    /// Private and outside backups. The mail is in a folder inside.
    home: PathBuf,
    device_name: String,
    keys: Keys,
    emit: Emit,
    phase: watch::Sender<Phase>,
    /// Starting and erasing, one at a time.
    changing: Mutex<()>,
}

pub fn fail(code: &str, message: &str) -> String {
    json!({ "code": code, "message": message }).to_string()
}

fn db_options(key: comail_core::db::DbKey) -> DbOptions {
    DbOptions {
        page_cache_kib: 8_192,
        mmap_bytes: 0,
        key: Some(key),
    }
}

impl Shell {
    pub fn new(home: PathBuf, device_name: String, keys: Keys, emit: Emit) -> Arc<Self> {
        Arc::new(Shell {
            home,
            device_name,
            keys,
            emit,
            phase: watch::Sender::new(Phase::Starting),
            changing: Default::default(),
        })
    }

    fn data(&self) -> PathBuf {
        self.home.join("data")
    }

    /// Start the engine, unless it runs. Called again after a failure.
    pub async fn start(&self) {
        let _one = self.changing.lock().await;
        if matches!(*self.phase.borrow(), Phase::Ready(_)) {
            return;
        }
        self.phase.send_replace(Phase::Starting);
        self.open().await;
    }

    async fn open(&self) {
        let next = match self.session().await {
            Ok(session) => Phase::Ready(session),
            Err(code) => {
                tracing::error!(code, "the mail engine didn't start");
                Phase::Failed(code)
            }
        };
        self.phase.send_replace(next);
    }

    async fn session(&self) -> Result<Arc<Session>, &'static str> {
        // Erasing was interrupted. The person asked for it, so it is finished.
        if self.home.join(ERASING).exists() {
            self.wipe().await.map_err(|_| "start_failed")?;
        }
        let data = self.data();
        std::fs::create_dir_all(&data).map_err(|_| "start_failed")?;
        let has_mail = Paths::at(data.clone()).db_file().exists();
        let keys = self.keys.clone();
        let key = blocking(move || keys.database_key(has_mail))
            .await
            .map_err(|e| match e {
                NoKey::Lost => "key_lost",
                NoKey::Silent => "keys_silent",
            })?;
        let credentials = Credentials::new(self.keys.clone());
        let (used, emit, events) = (credentials.clone(), self.emit.clone(), self.emit.clone());
        let host = Host {
            start: Box::new(move |paths, role| {
                let options = CoreOptions {
                    credentials: used.clone(),
                    db: db_options(key),
                    local_embeddings: false,
                    // Nothing may listen on a phone.
                    mcp_server: false,
                    role,
                    ..Default::default()
                };
                Box::pin(Core::start_with(paths, options))
            }),
            db: db_options(key),
            credentials,
            redirects: Arc::new(Loopback),
            device_name: self.device_name.clone(),
            attach: Box::new(move |core| {
                let emit = events.clone();
                let events = core.bus.subscribe();
                Box::new(Attached(tokio::spawn(comail_api::events::forward(
                    events,
                    move |name, value| emit(name, value),
                ))))
            }),
            emit: Box::new(move |name, value| emit(name, value)),
            body_days: Some(BODY_DAYS),
        };
        Session::start(data, host).await.map_err(|e| {
            // The error may name a file, never what is in it.
            tracing::error!("starting the mail engine: {e}");
            "start_failed"
        })
    }

    /// How the start went: "ready", or why not.
    pub async fn state(&self) -> &'static str {
        match self.settled().await {
            Phase::Failed(code) => code,
            _ => "ready",
        }
    }

    async fn settled(&self) -> Phase {
        let mut phase = self.phase.subscribe();
        // The sender lives as long as `self`.
        let settled = phase.wait_for(|p| !matches!(p, Phase::Starting)).await;
        settled
            .map(|p| p.clone())
            .unwrap_or(Phase::Failed("start_failed"))
    }

    /// The engine, once it runs. The page asks before that.
    pub async fn ready(&self) -> Result<Arc<Session>, String> {
        match self.settled().await {
            Phase::Ready(session) => Ok(session),
            Phase::Failed(code) => Err(fail(code, "the mail on this phone can't be opened")),
            Phase::Starting => Err(fail("start_failed", "the mail engine is starting")),
        }
    }

    /// For work that only makes sense when it already runs.
    pub fn running(&self) -> Option<Arc<Session>> {
        match &*self.phase.borrow() {
            Phase::Ready(session) => Some(session.clone()),
            _ => None,
        }
    }

    /// Run one of the commands every Slim Email host has.
    pub async fn dispatch(&self, command: &str, args: &Value, open_url: OpenUrl) -> Reply {
        if in_the_clear(command, args) {
            return Err(fail(
                "insecure_address",
                "the address has to begin with https",
            ));
        }
        let session = self.ready().await?;
        if command == "server_disconnect" {
            // A phone without its server can't fetch or send, so a copy left
            // behind would only look like working mail.
            let args = json!({ "keepCopy": false });
            return session.dispatch(command, &args, open_url).await;
        }
        session.dispatch(command, args, open_url).await
    }

    /// Sign out if the server can be reached, and leave nothing on the phone.
    pub async fn erase(&self) -> Result<(), String> {
        let _one = self.changing.lock().await;
        let failed = |_| fail("io", "not everything could be erased");
        let running = self.running();
        self.phase.send_replace(Phase::Starting);
        // From here on it is finished after a crash too.
        let marked = std::fs::create_dir_all(&self.home)
            .and_then(|()| std::fs::write(self.home.join(ERASING), b""));
        if let Some(session) = running {
            let args = json!({ "keepCopy": false });
            let leaving = session.dispatch("server_disconnect", &args, Box::new(|_| {}));
            if leaving.await.is_err() {
                tracing::warn!("leaving the server before erasing failed");
            }
            session.stop().await;
        }
        let wiped = match marked {
            Ok(()) => self.wipe().await,
            Err(e) => Err(e.to_string()),
        };
        // Even then: the person needs to see something, and can try again.
        self.open().await;
        wiped.map_err(failed)
    }

    async fn wipe(&self) -> Result<(), String> {
        let keys = self.keys.clone();
        // Without the keys the rest is noise, so they go first.
        blocking(move || keys.0.clear()).await?;
        match std::fs::remove_dir_all(self.data()) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
        std::fs::remove_file(self.home.join(ERASING)).map_err(|e| e.to_string())
    }
}

/// Follows one engine until the session drops it.
struct Attached(tokio::task::JoinHandle<()>);

impl Drop for Attached {
    fn drop(&mut self) {
        self.0.abort();
    }
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> T {
    match tokio::task::spawn_blocking(work).await {
        Ok(done) => done,
        Err(e) => std::panic::resume_unwind(e.into_panic()),
    }
}

/// The engine allows plain http to the machine itself, for a server that runs
/// on a computer. On a phone that is some other app, so only a build for
/// development may.
fn in_the_clear(command: &str, args: &Value) -> bool {
    let text = match command {
        "server_check" | "server_connect" | "server_set_up" => args["url"].as_str(),
        "server_connect_link" => args["link"].as_str(),
        _ => None,
    };
    !cfg!(debug_assertions) && text.is_some_and(is_clear)
}

fn is_clear(text: &str) -> bool {
    use comail_protocol::connect::ConnectLink;
    let link = ConnectLink::parse(text.trim()).ok();
    let address = link.as_ref().map_or(text, |l| l.url.as_str());
    comail_api::http::parse_address(address).is_ok_and(|url| url.scheme() != "https")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::keys::tests::Pretend;
    use std::path::Path;

    struct World {
        dir: tempfile::TempDir,
        place: Arc<Pretend>,
    }

    impl World {
        fn shell(&self) -> Arc<Shell> {
            let keys = Keys(self.place.clone());
            Shell::new(
                self.dir.path().into(),
                "Phone".into(),
                keys,
                Arc::new(|_, _| {}),
            )
        }
    }

    fn world() -> World {
        World {
            dir: tempfile::tempdir().unwrap(),
            place: Default::default(),
        }
    }

    async fn call(shell: &Shell, command: &str, args: Value) -> Result<Value, String> {
        let reply = shell.dispatch(command, &args, Box::new(|_| {})).await?;
        Ok(serde_json::from_str(&reply).unwrap())
    }

    async fn stop(shell: &Shell) {
        assert!(shell.running().unwrap().stop().await);
    }

    fn holds(dir: &Path, text: &[u8]) -> bool {
        std::fs::read_dir(dir).unwrap().any(|entry| {
            let path = entry.unwrap().path();
            match path.is_dir() {
                true => holds(&path, text),
                false => std::fs::read(path)
                    .unwrap()
                    .windows(text.len())
                    .any(|w| w == text),
            }
        })
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn the_page_may_ask_before_the_engine_runs() {
        let w = world();
        let shell = w.shell();
        let (asked, started) =
            tokio::join!(call(&shell, "server_status", json!({})), shell.start());
        assert_eq!(
            (asked.unwrap()["state"].clone(), started),
            (json!("off"), ())
        );
        // Another window starts it again: it stays the same one.
        let first = shell.running().unwrap();
        shell.start().await;
        assert!(Arc::ptr_eq(&first, &shell.running().unwrap()));
        stop(&shell).await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn what_is_kept_is_encrypted_and_opens_again() {
        let w = world();
        let snippet = json!({ "snippet": { "name": "greeting", "shortcut": null, "bodyText": "a very secret text" } });
        let shell = w.shell();
        shell.start().await;
        call(&shell, "save_snippet", snippet).await.unwrap();
        stop(&shell).await;
        assert!(!holds(w.dir.path(), b"a very secret text"));
        assert!(!holds(w.dir.path(), b"SQLite format 3"));
        let shell = w.shell();
        shell.start().await;
        let kept = call(&shell, "list_snippets", json!({})).await.unwrap();
        assert_eq!(kept[0]["bodyText"], "a very secret text");
        stop(&shell).await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn erasing_leaves_nothing_and_starts_as_new() {
        let w = world();
        let shell = w.shell();
        shell.start().await;
        let snippet = json!({ "snippet": { "name": "x", "shortcut": null, "bodyText": "gone" } });
        call(&shell, "save_snippet", snippet).await.unwrap();
        let before = w.place.kept.lock().unwrap().clone();
        shell.erase().await.unwrap();
        assert_eq!(shell.state().await, "ready");
        assert!(before != *w.place.kept.lock().unwrap());
        assert_eq!(
            call(&shell, "list_snippets", json!({})).await.unwrap(),
            json!([])
        );
        assert!(!w.dir.path().join(ERASING).exists());
        stop(&shell).await;
        // Interrupted right after it began.
        std::fs::write(w.dir.path().join(ERASING), b"").unwrap();
        std::fs::write(w.dir.path().join("data/left"), b"x").unwrap();
        let shell = w.shell();
        shell.start().await;
        assert_eq!(shell.state().await, "ready");
        assert!(!w.dir.path().join("data/left").exists());
        stop(&shell).await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn mail_is_never_thrown_away_for_a_key_store_that_is_silent() {
        let w = world();
        let shell = w.shell();
        shell.start().await;
        stop(&shell).await;
        *w.place.silent.lock().unwrap() = true;
        let shell = w.shell();
        shell.start().await;
        assert_eq!(shell.state().await, "keys_silent");
        assert!(call(&shell, "list_accounts", json!({}))
            .await
            .unwrap_err()
            .contains("keys_silent"));
        *w.place.silent.lock().unwrap() = false;
        shell.start().await;
        assert_eq!(shell.state().await, "ready");
        stop(&shell).await;
        // Really gone: said so, and only the person decides to start over.
        w.place.kept.lock().unwrap().clear();
        let shell = w.shell();
        shell.start().await;
        assert_eq!(shell.state().await, "key_lost");
        assert!(Paths::at(shell.data()).db_file().exists());
        shell.erase().await.unwrap();
        assert_eq!(shell.state().await, "ready");
        stop(&shell).await;
    }

    #[test]
    fn only_https_counts_as_protected() {
        for clear in [
            "http://localhost:8787",
            "HTTP://127.0.0.1",
            "slimemail://pair?v=1&server=http%3A%2F%2F127.0.0.1&code=x",
        ] {
            assert!(is_clear(clear), "{clear}");
        }
        for fine in ["https://mail.example", "mail.example", "localhost"] {
            assert!(!is_clear(fine), "{fine}");
        }
    }
}

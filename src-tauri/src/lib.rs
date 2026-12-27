mod files;
mod keys;
mod log;
mod shell;

use keys::{Keys, PhonePlace};
use serde_json::{json, Value};
use shell::{fail, Shell};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::ipc::{Invoke, InvokeBody, Response};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_phone::PhoneExt;
use tokio::sync::watch;

/// What the rest of the app needs to know of the phone.
struct Places {
    cache: PathBuf,
}

/// Commands only the phone app has. Every other one is the engine's.
const OWN: &[&str] = &[
    "app_state",
    "app_retry",
    "app_erase",
    "app_resumed",
    "open_attachment",
    "share_attachment",
    "save_attachment",
    "local_network",
    "ask_local_network",
    "server_look",
    "server_prove",
    "server_request",
];

fn answer(invoke: Invoke) -> bool {
    let command = invoke.message.command().to_owned();
    if !OWN.contains(&command.as_str()) && comail_api::policy(&command).is_none() {
        invoke.resolver.reject(fail("other", "not on a phone"));
        return true;
    }
    let Invoke {
        message, resolver, ..
    } = invoke;
    resolver.respond_async(async move {
        let app = message.webview().app_handle().clone();
        let args = match message.payload() {
            InvokeBody::Json(args) => args,
            InvokeBody::Raw(_) => &Value::Null,
        };
        let reply = match OWN.contains(&command.as_str()) {
            true => own(&app, &command, args).await.map(|v| v.to_string()),
            false => {
                let opener = app.clone();
                let open_url = Box::new(move |url: String| {
                    let _ = opener.opener().open_url(url, None::<String>);
                });
                shell_of(&app)
                    .await?
                    .dispatch(&command, args, open_url)
                    .await
            }
        };
        reply.map(Response::new).map_err(Into::into)
    });
    true
}

/// The shell, once the phone has said where the app's folders are. The page can
/// ask before that: its window is made first. `Some(None)`: it said nothing.
struct Slot(watch::Sender<Option<Option<Arc<Shell>>>>);

async fn shell_of(app: &AppHandle) -> Result<Arc<Shell>, String> {
    let mut slot = app.state::<Slot>().0.subscribe();
    let filled = slot.wait_for(Option::is_some).await;
    filled
        .ok()
        .and_then(|shell| shell.clone().flatten())
        .ok_or_else(|| fail("start_failed", "the phone gave the app no folder"))
}

/// The native side answers on the main thread, so waiting for it happens elsewhere.
async fn native<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&AppHandle) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || work(&app))
        .await
        .map_err(|_| fail("other", "the phone didn't answer"))?
        .map_err(|e| fail("other", &e))
}

fn parse<T: for<'a> serde::Deserialize<'a>>(args: &Value) -> Result<T, String> {
    serde_json::from_value(args.clone()).map_err(|_| fail("other", "invalid arguments"))
}

async fn own(app: &AppHandle, command: &str, args: &Value) -> Result<Value, String> {
    let text = |name: &str| args[name].as_str().unwrap_or_default().to_owned();
    match command {
        "local_network" => native(app, |a| a.phone().local_network())
            .await
            .map(|x| json!(x)),
        "ask_local_network" => native(app, |a| a.phone().ask_local_network())
            .await
            .map(|x| json!(x)),
        // The next ones answer also when the mail can't be opened.
        "app_state" => match shell_of(app).await {
            Ok(shell) => Ok(json!(shell.state().await)),
            Err(_) => Ok(json!("start_failed")),
        },
        "app_retry" => {
            let shell = shell_of(app).await?;
            shell.start().await;
            Ok(json!(shell.state().await))
        }
        "app_erase" => {
            shell_of(app).await?.erase().await?;
            for left in ["open", "picked"] {
                let _ = std::fs::remove_dir_all(app.state::<Places>().cache.join(left));
            }
            Ok(Value::Null)
        }
        "app_resumed" => {
            if let Some(session) = shell_of(app).await?.running() {
                session.resumed();
            }
            Ok(Value::Null)
        }
        "open_attachment" | "share_attachment" => {
            let wanted: files::Wanted = parse(args)?;
            let shell = shell_of(app).await?;
            let path = files::take_out(&shell, &app.state::<Places>().cache, &wanted).await?;
            let sharing = command == "share_attachment";
            native(app, move |a| {
                let (path, mime) = (path.to_string_lossy(), wanted.mime_type.as_deref());
                match sharing {
                    true => a.phone().share_file(&path, mime),
                    false => a.phone().open_file(&path, mime),
                }
            })
            .await
            .map_err(|_| fail("no_app", "no app opens this file"))?;
            Ok(Value::Null)
        }
        "save_attachment" => {
            let id = args["attachmentId"].as_i64().unwrap_or_default();
            let dest = text("dest");
            // The page can't name a path: only what the system's picker gave out.
            if !dest.starts_with("content://") {
                return Err(fail("other", "not a picked place"));
            }
            let taken = app.state::<Places>().cache.join("open");
            let folder = taken.join(format!("save-{:016x}", rand::random::<u64>()));
            std::fs::create_dir_all(&folder).map_err(|_| fail("io", "no room for the file"))?;
            let path = folder.join("file");
            let saved = files::save(&*shell_of(app).await?, id, &path).await;
            let written = match saved {
                Err(e) => Err(e),
                Ok(()) => {
                    let from = path.to_string_lossy().into_owned();
                    native(app, move |a| a.phone().write_out(&from, &dest)).await
                }
            };
            let _ = std::fs::remove_dir_all(&folder);
            written.map(|()| Value::Null)
        }
        // Before there is a connection, so without the engine.
        "server_look" => {
            let url = comail_api::http::parse_address(&text("url"))
                .map_err(|_| fail("bad_address", "not an address"))?;
            match comail_api::http::look(&url).await {
                Ok(seen) => Ok(json!(seen)),
                Err(_) => Err(fail("unreachable", "no answer")),
            }
        }
        "server_prove" => {
            let session = shell_of(app).await?.ready().await?;
            session.is_same_server().await.map(|same| json!(same))
        }
        "server_request" => {
            let path = text("path");
            // The page shows strangers' emails. It gets no more of the sign-in
            // than the notifications need.
            if !may_ask(&path) {
                return Err(fail("other", "not a path for the page"));
            }
            let session = shell_of(app).await?.ready().await?;
            let body = Some(&args["body"]).filter(|b| !b.is_null());
            session.request(&text("method"), &path, body).await
        }
        _ => Err(fail("other", "not on a phone")),
    }
}

fn may_ask(path: &str) -> bool {
    ["/v1/notifications/subscription", "/v1/notifications/test"].contains(&path)
}

/// Once per process. Android can make a new window for a running app, and
/// that one finds everything as it was.
fn start(app: &AppHandle) {
    log::init();
    let about = match app.phone().about() {
        Ok(about) => about,
        Err(e) => {
            tracing::error!("{e}");
            app.state::<Slot>().0.send_replace(Some(None));
            return;
        }
    };
    // Android has no folder for temporary files that an app may use.
    std::env::set_var("TMPDIR", &about.cache);
    let events = app.clone();
    let shell = Shell::new(
        about.data,
        about.name,
        Keys(Arc::new(PhonePlace(app.clone()))),
        Arc::new(move |name, value| {
            let _ = events.emit(name, value);
        }),
    );
    app.manage(Places { cache: about.cache });
    app.state::<Slot>()
        .0
        .send_replace(Some(Some(shell.clone())));
    // The window needn't wait for it: the page's first questions do.
    tauri::async_runtime::spawn(async move { shell.start().await });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_phone::init())
        .plugin(tauri_plugin_picked_files::init())
        .plugin(tauri_plugin_code_scanner::init())
        .plugin(tauri_plugin_notifications::init())
        .plugin(tauri_plugin_mail_widgets::init())
        .plugin(tauri_plugin_window_fold::init())
        .manage(Slot(watch::Sender::new(None)))
        .invoke_handler(answer)
        .setup(|app| {
            start(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Slim Email");
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_page_can_only_ask_about_notifications() {
        assert!(super::may_ask("/v1/notifications/subscription"));
        for path in [
            "/v1/devices",
            "/v1/notifications/../devices",
            "/v1/notifications/subscription?x",
            "",
        ] {
            assert!(!super::may_ask(path), "{path}");
        }
    }
}

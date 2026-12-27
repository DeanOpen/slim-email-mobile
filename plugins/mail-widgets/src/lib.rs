//! The widgets draw from a small snapshot the app writes (`update`). They never
//! open the mail database and never touch the network. A tap starts the app with
//! a `slimemail://` address, which the app collects with `take`.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_mail_widgets);

/// iOS hands addresses to the app itself, so they wait here. On Android the
/// native plugin sees them first and answers `take` itself.
#[cfg(target_os = "ios")]
mod opened {
    use std::sync::Mutex;

    #[derive(Default)]
    pub struct Opened(pub Mutex<Option<String>>);

    #[derive(serde::Serialize)]
    pub struct Taken {
        open: Option<String>,
    }

    #[tauri::command]
    pub fn take(opened: tauri::State<'_, Opened>) -> Taken {
        Taken { open: opened.0.lock().ok().and_then(|mut waiting| waiting.take()) }
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    let builder = Builder::new("mail-widgets");
    #[cfg(target_os = "ios")]
    let builder = builder
        .invoke_handler(tauri::generate_handler![opened::take])
        .on_event(|app, event| {
            use tauri::Manager;
            if let tauri::RunEvent::Opened { urls } = event {
                let ours = urls.iter().rev().find(|url| url.scheme() == "slimemail");
                if let (Some(url), Ok(mut waiting)) = (ours, app.state::<opened::Opened>().0.lock()) {
                    *waiting = Some(url.to_string());
                }
            }
        });
    builder
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("email.slim.mailwidgets", "MailWidgetsPlugin")?;
            #[cfg(target_os = "ios")]
            {
                use tauri::Manager;
                _app.manage(opened::Opened::default());
                _api.register_ios_plugin(init_plugin_mail_widgets)?;
            }
            Ok(())
        })
        .build()
}

//! Reports the facts about a foldable's window: the folds inside it, the display
//! it is on and how much of it it fills. What they mean is decided in one place,
//! `src/layout/screen.ts`, so it can be tested without a device.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_window_fold);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("window-fold")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("email.slim.windowfold", "WindowFoldPlugin")?;
            #[cfg(target_os = "ios")]
            _api.register_ios_plugin(init_plugin_window_fold)?;
            Ok(())
        })
        .build()
}

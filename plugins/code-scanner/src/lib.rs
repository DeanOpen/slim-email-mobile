//! Shows the camera, reads one QR code and closes again. No picture is kept, and
//! none leaves the native side: the app only gets the text of the code.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_code_scanner);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("code-scanner")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("email.slim.codescanner", "CodeScannerPlugin")?;
            #[cfg(target_os = "ios")]
            _api.register_ios_plugin(init_plugin_code_scanner)?;
            Ok(())
        })
        .build()
}

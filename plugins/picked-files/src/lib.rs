//! Android hands out `content://` addresses for picked files. The mail engine
//! needs a real path, and people expect the real name, so the file is copied
//! into the app's private cache.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("picked-files")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("email.slim.pickedfiles", "PickedFilesPlugin")?;
            Ok(())
        })
        .build()
}

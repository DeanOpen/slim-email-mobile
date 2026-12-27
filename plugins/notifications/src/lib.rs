//! Notifications from the person's own server, without anyone's push service.
//! All of it is native, because the page isn't running when mail arrives:
//! see `docs/notifications-android.md`. On an iPhone it does nothing yet.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("notifications")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("email.slim.notifications", "NotificationsPlugin")?;
            Ok(())
        })
        .build()
}

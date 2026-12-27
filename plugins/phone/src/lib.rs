//! What the mail engine needs from a phone. The page can't call any of this:
//! `build.rs` names no command, so Tauri refuses them there.

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_phone);

/// Fixed words, never the system's own message: that may quote what it was given.
pub type Result<T> = std::result::Result<T, String>;

#[derive(Debug, Clone, Deserialize)]
pub struct About {
    /// The name the person gave the phone, or its model.
    pub name: String,
    /// Private, and left out of every backup.
    pub data: PathBuf,
    /// Private, and emptied by the system when it needs room.
    pub cache: PathBuf,
}

/// What the safe place holds under a name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Kept {
    Nothing,
    Secret(String),
    /// There is something, and the key to it is gone for good.
    Lost,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalNetwork {
    /// The system lets the app reach devices in the home network.
    pub allowed: bool,
}

pub struct Phone<R: Runtime> {
    #[cfg(mobile)]
    native: tauri::plugin::PluginHandle<R>,
    #[cfg(not(mobile))]
    native: std::marker::PhantomData<fn() -> R>,
}

impl<R: Runtime> Phone<R> {
    /// Blocks until the native side answers.
    fn run<T: DeserializeOwned>(&self, command: &str, args: serde_json::Value) -> Result<T> {
        #[cfg(mobile)]
        return self
            .native
            .run_mobile_plugin(command, args)
            .map_err(|_| format!("the phone refused: {command}"));
        #[cfg(not(mobile))]
        {
            let _ = (args, &self.native);
            Err(format!("not on this system: {command}"))
        }
    }

    pub fn about(&self) -> Result<About> {
        self.run("about", serde_json::json!({}))
    }

    pub fn read_secret(&self, name: &str) -> Result<Kept> {
        #[derive(Deserialize)]
        struct Read {
            value: Option<String>,
            #[serde(default)]
            lost: bool,
        }
        let read: Read = self.run("readSecret", serde_json::json!({ "name": name }))?;
        Ok(match read {
            Read { lost: true, .. } => Kept::Lost,
            Read { value: None, .. } => Kept::Nothing,
            Read { value: Some(s), .. } => Kept::Secret(s),
        })
    }

    pub fn save_secret(&self, name: &str, value: &str) -> Result<()> {
        self.run::<serde_json::Value>(
            "saveSecret",
            serde_json::json!({ "name": name, "value": value }),
        )
        .map(drop)
    }

    pub fn remove_secret(&self, name: &str) -> Result<()> {
        self.run::<serde_json::Value>("removeSecret", serde_json::json!({ "name": name }))
            .map(drop)
    }

    /// Every secret, and the key they were encrypted with.
    pub fn clear_secrets(&self) -> Result<()> {
        self.run::<serde_json::Value>("clearSecrets", serde_json::json!({}))
            .map(drop)
    }

    /// Let another app show the file. It must be in `cache/open`.
    pub fn open_file(&self, path: &str, mime: Option<&str>) -> Result<()> {
        self.run::<serde_json::Value>("openFile", serde_json::json!({ "path": path, "mime": mime }))
            .map(drop)
    }

    /// The system's share sheet. The file must be in `cache/open`.
    pub fn share_file(&self, path: &str, mime: Option<&str>) -> Result<()> {
        self.run::<serde_json::Value>(
            "shareFile",
            serde_json::json!({ "path": path, "mime": mime }),
        )
        .map(drop)
    }

    /// Copy a file to where the person pointed in the system's file picker.
    pub fn write_out(&self, path: &str, uri: &str) -> Result<()> {
        self.run::<serde_json::Value>("writeOut", serde_json::json!({ "path": path, "uri": uri }))
            .map(drop)
    }

    pub fn local_network(&self) -> Result<LocalNetwork> {
        self.run("localNetwork", serde_json::json!({}))
    }

    /// Shows the system's question, so only after saying why.
    pub fn ask_local_network(&self) -> Result<LocalNetwork> {
        self.run("askLocalNetwork", serde_json::json!({}))
    }
}

pub trait PhoneExt<R: Runtime> {
    fn phone(&self) -> &Phone<R>;
}

impl<R: Runtime, T: Manager<R>> PhoneExt<R> for T {
    fn phone(&self) -> &Phone<R> {
        self.state::<Phone<R>>().inner()
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("phone")
        .setup(|app, _api| {
            #[cfg(target_os = "android")]
            let native = _api.register_android_plugin("email.slim.phone", "PhonePlugin")?;
            #[cfg(target_os = "ios")]
            let native = _api.register_ios_plugin(init_plugin_phone)?;
            #[cfg(not(mobile))]
            let native = std::marker::PhantomData;
            app.manage(Phone::<R> { native });
            Ok(())
        })
        .build()
}

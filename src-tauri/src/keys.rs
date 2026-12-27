//! The phone's secrets: the sign-in at the server, and the key to the mail kept
//! here. Android's Keystore or the iPhone's keychain holds them.

use comail_core::accounts::credentials::CredentialStore;
use comail_core::db::DbKey;
use comail_core::error::{CoreError, Result};
use std::sync::Arc;
use tauri::{AppHandle, Runtime};
use tauri_plugin_phone::{Kept, PhoneExt};

/// Not one of the engine's own names, which start with an account's number.
const DATABASE_KEY: &str = "app:database_key";

/// Where secrets go. A trait, so the rules below can be tested without a phone.
pub trait SafePlace: Send + Sync {
    fn read(&self, name: &str) -> std::result::Result<Kept, String>;
    fn save(&self, name: &str, value: &str) -> std::result::Result<(), String>;
    fn remove(&self, name: &str) -> std::result::Result<(), String>;
    fn clear(&self) -> std::result::Result<(), String>;
}

pub struct PhonePlace<R: Runtime>(pub AppHandle<R>);

impl<R: Runtime> SafePlace for PhonePlace<R> {
    fn read(&self, name: &str) -> std::result::Result<Kept, String> {
        self.0.phone().read_secret(name)
    }
    fn save(&self, name: &str, value: &str) -> std::result::Result<(), String> {
        self.0.phone().save_secret(name, value)
    }
    fn remove(&self, name: &str) -> std::result::Result<(), String> {
        self.0.phone().remove_secret(name)
    }
    fn clear(&self) -> std::result::Result<(), String> {
        self.0.phone().clear_secrets()
    }
}

#[derive(Clone)]
pub struct Keys(pub Arc<dyn SafePlace>);

/// Why the mail on this phone can't be opened.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NoKey {
    /// There is mail, and its key is gone for good.
    Lost,
    /// The key store doesn't answer. It may later.
    Silent,
}

impl Keys {
    /// Save, and make sure of it: a sign-in that is silently lost would show up
    /// only after the next start.
    fn keep(&self, name: &str, value: &str) -> std::result::Result<(), String> {
        self.0.save(name, value)?;
        match self.0.read(name)? {
            Kept::Secret(kept) if kept == value => Ok(()),
            _ => Err("the phone didn't keep a secret".into()),
        }
    }

    /// The key to the mail in the data folder, or a new one when there is no
    /// mail yet. `has_mail`: a database is there.
    pub fn database_key(&self, has_mail: bool) -> std::result::Result<DbKey, NoKey> {
        let silent = |_| NoKey::Silent;
        if has_mail {
            return match self.0.read(DATABASE_KEY).map_err(silent)? {
                Kept::Secret(text) => parse(&text).ok_or(NoKey::Lost),
                Kept::Nothing | Kept::Lost => Err(NoKey::Lost),
            };
        }
        // An iPhone keeps secrets when an app is removed. Those of an earlier
        // install are of no use without its mail.
        self.0.clear().map_err(silent)?;
        let bytes: [u8; 32] = rand::random();
        let text: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        self.keep(DATABASE_KEY, &text).map_err(silent)?;
        Ok(DbKey::new(bytes))
    }
}

fn parse(text: &str) -> Option<DbKey> {
    if text.len() != 64 || !text.is_ascii() {
        return None;
    }
    let mut bytes = [0; 32];
    for (i, byte) in bytes.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[2 * i..2 * i + 2], 16).ok()?;
    }
    Some(DbKey::new(bytes))
}

impl CredentialStore for Keys {
    fn store(&self, key: &str, secret: &str) -> Result<()> {
        self.keep(key, secret).map_err(CoreError::Keyring)
    }

    fn load(&self, key: &str) -> Result<Option<String>> {
        match self.0.read(key).map_err(CoreError::Keyring)? {
            Kept::Secret(secret) => Ok(Some(secret)),
            // As good as none: the person signs in again.
            Kept::Nothing | Kept::Lost => Ok(None),
        }
    }

    fn delete(&self, key: &str) -> Result<()> {
        self.0.remove(key).map_err(CoreError::Keyring)
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::sync::Mutex;

    /// A key store with every way of failing.
    #[derive(Default)]
    pub struct Pretend {
        pub kept: Mutex<HashMap<String, Kept>>,
        pub silent: Mutex<bool>,
        /// Says it saved something and didn't, as `keyring` does on Android.
        pub forgets: Mutex<bool>,
    }

    impl Pretend {
        fn answers(&self) -> std::result::Result<(), String> {
            match *self.silent.lock().unwrap() {
                true => Err("silent".into()),
                false => Ok(()),
            }
        }
    }

    impl SafePlace for Pretend {
        fn read(&self, name: &str) -> std::result::Result<Kept, String> {
            self.answers()?;
            let kept = self.kept.lock().unwrap();
            Ok(kept.get(name).cloned().unwrap_or(Kept::Nothing))
        }
        fn save(&self, name: &str, value: &str) -> std::result::Result<(), String> {
            self.answers()?;
            if !*self.forgets.lock().unwrap() {
                let value = Kept::Secret(value.into());
                self.kept.lock().unwrap().insert(name.into(), value);
            }
            Ok(())
        }
        fn remove(&self, name: &str) -> std::result::Result<(), String> {
            self.answers()?;
            self.kept.lock().unwrap().remove(name);
            Ok(())
        }
        fn clear(&self) -> std::result::Result<(), String> {
            self.answers()?;
            self.kept.lock().unwrap().clear();
            Ok(())
        }
    }

    fn keys() -> (Arc<Pretend>, Keys) {
        let place = Arc::new(Pretend::default());
        (place.clone(), Keys(place))
    }

    #[test]
    fn the_key_stays_the_same_while_there_is_mail() {
        let (_, keys) = keys();
        let first = keys.database_key(false).unwrap();
        assert!(first == keys.database_key(true).unwrap());
        // No mail any more: nothing old is used for the new.
        assert!(first != keys.database_key(false).unwrap());
    }

    #[test]
    fn an_earlier_installs_sign_in_is_not_used() {
        let (_, keys) = keys();
        keys.store("0:server_token", "old").unwrap();
        keys.database_key(false).unwrap();
        assert_eq!(keys.load("0:server_token").unwrap(), None);
    }

    #[test]
    fn a_silent_key_store_is_not_a_lost_key() {
        let (place, keys) = keys();
        keys.database_key(false).unwrap();
        *place.silent.lock().unwrap() = true;
        assert_eq!(keys.database_key(true).err(), Some(NoKey::Silent));
        assert_eq!(keys.database_key(false).err(), Some(NoKey::Silent));
        *place.silent.lock().unwrap() = false;
        assert!(keys.database_key(true).is_ok());
        for broken in [Kept::Lost, Kept::Secret("é".repeat(32))] {
            let mut kept = place.kept.lock().unwrap();
            kept.insert(DATABASE_KEY.into(), broken);
            drop(kept);
            assert_eq!(keys.database_key(true).err(), Some(NoKey::Lost));
        }
    }

    #[test]
    fn a_secret_that_is_not_kept_is_an_error() {
        let (place, keys) = keys();
        *place.forgets.lock().unwrap() = true;
        assert!(keys.store("0:server_token", "t").is_err());
        assert_eq!(keys.database_key(false).err(), Some(NoKey::Silent));
    }
}

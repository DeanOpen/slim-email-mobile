//! Attachments leave the encrypted store only when the person opens, shares or
//! saves one, and only into a folder that is emptied at the next start.

use crate::shell::{fail, Shell};
use serde::Deserialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Wanted {
    pub attachment_id: i64,
    pub filename: Option<String>,
    pub mime_type: Option<String>,
}

/// The name comes from whoever sent the email.
fn safe_name(name: Option<&str>) -> String {
    let name: String = name
        .unwrap_or_default()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let name = name.trim().trim_start_matches('.');
    // The end holds the file's type. File systems count bytes.
    let mut from = name.len().saturating_sub(120);
    while !name.is_char_boundary(from) {
        from += 1;
    }
    match name[from..].trim_start_matches('.') {
        "" => "file".into(),
        name => name.into(),
    }
}

/// A tap on an attachment must never install or run something.
fn runs_code(name: &str) -> bool {
    let ending = name
        .rsplit_once('.')
        .map(|(_, e)| e.trim().to_ascii_lowercase());
    comail_core::quarantine::runs_code(Path::new(name))
        || matches!(
            ending.as_deref(),
            Some("apk" | "apks" | "apkm" | "xapk" | "aab" | "ipa")
        )
}

/// Take an attachment out, for another app.
pub async fn take_out(shell: &Shell, cache: &Path, wanted: &Wanted) -> Result<PathBuf, String> {
    let name = safe_name(wanted.filename.as_deref());
    if runs_code(&name) {
        return Err(fail(
            "blocked_file_type",
            "This file type can run code, so it can't be opened from an email.",
        ));
    }
    let id: [u8; 8] = rand::random();
    let id: String = id.iter().map(|b| format!("{b:02x}")).collect();
    let folder = cache.join("open").join(id);
    std::fs::create_dir_all(&folder).map_err(|_| fail("io", "no room for the file"))?;
    let path = folder.join(name);
    save(shell, wanted.attachment_id, &path).await?;
    Ok(path)
}

pub async fn save(shell: &Shell, attachment_id: i64, path: &Path) -> Result<(), String> {
    let args: Value = json!({ "attachmentId": attachment_id, "dest": path });
    let saved = shell.dispatch("save_attachment", &args, Box::new(|_| {}));
    saved.await.map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_senders_name_stays_a_name() {
        assert_eq!(safe_name(Some("Báo cáo Q4.pdf")), "Báo cáo Q4.pdf");
        assert_eq!(
            safe_name(Some("../../data/comail.db")),
            "_.._data_comail.db"
        );
        assert_eq!(safe_name(Some(" \u{0}..")), "_..");
        for nothing in [None, Some(""), Some("..."), Some("  ")] {
            assert_eq!(safe_name(nothing), "file");
        }
        let long = safe_name(Some(&format!("{}.pdf", "ế".repeat(200))));
        assert!(long.len() <= 120 && long.ends_with(".pdf"));
    }

    #[test]
    fn programs_are_not_opened() {
        for name in ["game.apk", "GAME.APK ", "setup.exe", "a.pdf.xapk"] {
            assert!(runs_code(name), "{name}");
        }
        assert!(!runs_code("apk.pdf") && !runs_code("photo"));
    }
}

/// `copy_in` has no Rust side: Tauri passes it straight on to the native plugin.
const COMMANDS: &[&str] = &["copy_in"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}

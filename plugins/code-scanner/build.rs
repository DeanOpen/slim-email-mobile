/// None has a Rust side: Tauri passes them straight on to the native plugin.
const COMMANDS: &[&str] = &["camera", "scan", "settings"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").ios_path("ios").build();
}

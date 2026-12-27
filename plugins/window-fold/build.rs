/// `current` has no Rust side: Tauri passes it straight on to the native plugin.
const COMMANDS: &[&str] = &["current", "register_listener", "remove_listener"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .ios_path("ios")
        .build();
}

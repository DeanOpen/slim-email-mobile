/// None has a Rust side: Tauri passes them straight on to the native plugin.
const COMMANDS: &[&str] = &["set_server", "remove_server", "set_options", "join_relay", "leave_relay", "set_reminders", "status", "viewing", "ask_battery", "ask_local_network", "open_settings"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}

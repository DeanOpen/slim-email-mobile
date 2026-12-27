fn main() {
    // No command is for the page: it could read the keys to all the mail.
    // Only the app's own Rust side calls the native one.
    tauri_plugin::Builder::new(&[])
        .android_path("android")
        .ios_path("ios")
        .build();
}

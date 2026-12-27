#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_picked_files::init())
        .plugin(tauri_plugin_code_scanner::init())
        .plugin(tauri_plugin_notifications::init())
        .plugin(tauri_plugin_mail_widgets::init())
        .plugin(tauri_plugin_window_fold::init())
        .run(tauri::generate_context!())
        .expect("error while running Slim Email");
}

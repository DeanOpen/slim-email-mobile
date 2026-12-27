# Parity with the desktop app

What the desktop can do, and whether this app does it. `test/parity.test.ts` reads this file: it fails when a
backend command has no row, when a row says "works" but nothing in the app reaches the command, or when one
marked "missing" has been built. A command counts as reached only if a function on the way from `src/` calls it.
"Works" here means built and wired up; whether it behaves is for the checks in a browser and on real devices.
Settings have a list of their own, `src/screens/settings/catalog.ts`, checked by `test/settings.test.ts` (each one
has a control) and `test/settings-read.test.ts` (each one is read by something).

- **works**: reachable by touch
- **missing**: still to build
- **in Settings**: still to build, on a Settings page
- **not on a phone**: can't exist there, with the reason

## Counts at the start (2026-12-27)

| | Total | Works | Missing | In Settings | Not on a phone |
|---|---|---|---|---|---|
| Backend commands | 152 | 50 | 35 | 43 | 24 |
| Command menu entries | 107 | 59 | 40 | 4 | 4 |

## Counts now

| | Total | Works | Missing | Not on a phone |
|---|---|---|---|---|
| Backend commands | 178 | 133 | 13 | 32 |
| Command menu entries | 107 | 103 | 0 | 4 |

Beyond commands: list rows show up to two labels, as on the desktop, by name where there is room and as a coloured
dot on a narrow list. The Layout page switches them off.

## Backend commands

| Name | Status | Note |
|---|---|---|
| `list_accounts` | works |  |
| `add_account_password` | works |  |
| `test_connection` | works |  |
| `set_account_display_name` | works |  |
| `remove_account` | works |  |
| `start_oauth` | works |  |
| `reauth_account` | works |  |
| `cancel_oauth` | works |  |
| `list_threads` | works |  |
| `get_thread` | works |  |
| `prepare_compose_source` | works |  |
| `get_body` | not on a phone | The desktop doesn't use it either; get_thread brings the text |
| `thread_unsubscribe_message` | works |  |
| `unsubscribe_message` | works |  |
| `sender_inbox_threads` | works |  |
| `list_subscriptions` | works |  |
| `get_attachment` | works |  |
| `open_attachment` | works | The viewer shows most files; this hands one to another app |
| `save_attachment` | works |  |
| `open_logs_dir` | not on a phone | No file manager to show a folder in |
| `fetch_notice` | works |  |
| `data_location_status` | not on a phone | The system decides where an app keeps its data |
| `data_location_usage` | works |  |
| `data_location_check` | not on a phone | The system decides where an app keeps its data |
| `data_location_schedule` | not on a phone | The system decides where an app keeps its data |
| `data_location_cancel` | not on a phone | The system decides where an app keeps its data |
| `data_location_forget` | not on a phone | The system decides where an app keeps its data |
| `open_data_dir` | not on a phone | The system decides where an app keeps its data |
| `focus_main_window` | not on a phone | One window, always in front |
| `main_window_stays_hidden` | not on a phone | No tray to start hidden in |
| `autostart_enabled` | not on a phone | Phones don't start apps at sign-in |
| `set_autostart` | not on a phone | Phones don't start apps at sign-in |
| `set_tray_unread` | not on a phone | No tray |
| `preview_attachment` | works |  |
| `list_folders` | works |  |
| `create_archive_folder` | works |  |
| `perform_action` | works |  |
| `undo_last` | works |  |
| `cancel_send` | works |  |
| `send_now` | works |  |
| `save_draft` | works | Attachments keep only a file name until the native file picker exists |
| `get_draft` | not on a phone | The desktop only uses it to move a draft into a window of its own; drafts here reopen with reopen_draft |
| `reopen_draft` | works |  |
| `delete_draft` | works |  |
| `queue_send` | works |  |
| `list_contacts` | works |  |
| `suggest_contacts` | works |  |
| `cancel_follow_up` | works |  |
| `org_photos_status` | works |  |
| `allow_org_photos` | works |  |
| `last_sending_account` | works |  |
| `search` | works |  |
| `explain_search` | works |  |
| `record_search_open` | works |  |
| `clear_search_history` | works |  |
| `warm_search_embedding` | works |  |
| `list_snippets` | works |  |
| `save_snippet` | works |  |
| `delete_snippet` | works |  |
| `use_snippet` | works |  |
| `set_split_color` | works |  |
| `list_splits` | works |  |
| `save_split` | works |  |
| `delete_split` | works |  |
| `find_matching_split` | works |  |
| `move_to_tab` | works |  |
| `explain_route` | works |  |
| `preview_split_condition` | works |  |
| `reorder_tabs` | works |  |
| `list_labels` | works |  |
| `save_label` | works |  |
| `delete_label` | works |  |
| `restore_auto_labels` | works |  |
| `sync_now` | works |  |
| `get_sync_status` | works |  |
| `unread_counts` | works |  |
| `tab_totals` | works |  |
| `relabel_auto` | works |  |
| `reroute_all` | works |  |
| `get_settings` | works |  |
| `sender_avatar` | works |  |
| `set_settings` | works |  |
| `export_settings` | works |  |
| `inspect_settings_file` | works |  |
| `import_settings` | works |  |
| `print_page` | works |  |
| `mcp_status` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_get_token` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_regenerate_token` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_activity` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_list_clients` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_client_snippet` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_install_client` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `list_events` | works |  |
| `events_for_message` | works |  |
| `create_event` | works |  |
| `rsvp_event` | works |  |
| `update_event` | works |  |
| `delete_event` | works |  |
| `connect_calendar` | works |  |
| `disconnect_calendar` | works |  |
| `list_stuck_changes` | works |  |
| `zoom_status` | works |  |
| `connect_zoom` | works |  |
| `disconnect_zoom` | works |  |
| `open_tracking_status` | works |  |
| `server_opens_check` | works |  |
| `set_account_password` | missing | The desktop has no page for it either |
| `list_calendars` | works |  |
| `set_calendar_enabled` | works |  |
| `set_calendar_color` | works |  |
| `set_default_calendar` | works |  |
| `calendar_sync_now` | works |  |
| `connect_contacts` | works |  |
| `disconnect_contacts` | works |  |
| `server_status` | missing | Comes with the connection to a server |
| `server_check` | missing | Comes with the connection to a server |
| `server_connect` | missing | Comes with the connection to a server |
| `server_connect_link` | missing | Comes with the connection to a server |
| `server_set_up` | missing | Comes with the connection to a server |
| `server_recovery_key` | missing | Comes with the connection to a server |
| `server_recovery_key_save` | missing | Comes with the connection to a server |
| `server_recovery_key_confirm` | missing | Comes with the connection to a server |
| `server_pairing_code` | missing | Comes with the connection to a server |
| `server_devices` | missing | Comes with the connection to a server |
| `server_revoke_device` | missing | Comes with the connection to a server |
| `server_disconnect` | missing | Comes with the connection to a server |
| `server_move_preview` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `server_move_start` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `server_move_progress` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `server_move_cancel` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `server_move_give_up` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `server_host_status` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `server_host_start` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `server_host_stop` | not on a phone | A phone starts empty and gets its mail from the server; it can't be one or move mail to one |
| `list_contact_servers` | works |  |
| `set_address_book_enabled` | works |  |
| `contacts_sync_now` | works |  |
| `get_contact_card` | works |  |
| `list_calendar_logins` | works |  |
| `take_pending_mailtos` | works |  |
| `ui_ready` | works |  |
| `open_compose_window` | not on a phone | One window; the composer is a pane beside the email |
| `take_compose_payload` | not on a phone | Belongs to the separate compose window |
| `cinema_close` | not on a phone | Desktop intro window |
| `ai_status` | works |  |
| `latest_verification_code` | works |  |
| `ai_list_models` | works |  |
| `ai_usage_stats` | works |  |
| `email_stats` | works |  |
| `ai_plan_automation` | works |  |
| `set_rule_webhook_token` | works |  |
| `has_rule_webhook_token` | works |  |
| `test_rule_webhook` | works |  |
| `set_ai_key` | works |  |
| `set_decision_key` | works |  |
| `test_decision_provider` | works |  |
| `create_category` | works |  |
| `ai_command` | works |  |
| `ai_search_filter` | works |  |
| `ai_summarize` | works |  |
| `ai_quick_replies` | works |  |
| `ai_draft` | works |  |
| `ai_translate` | works |  |
| `detect_language` | works |  |
| `ai_draft_actions` | works |  |
| `ai_proofread` | works |  |
| `ai_signature` | works |  |
| `ai_learn_voice` | works |  |
| `assistant_send` | works |  |
| `assistant_stop` | works |  |
| `assistant_decide` | works |  |
| `assistant_list` | works |  |
| `assistant_get` | works |  |
| `assistant_rename` | works |  |
| `assistant_delete` | works |  |
| `embedding_status` | works |  |
| `semantic_reindex` | works |  |

## Command menu entries

| Name | Status | Note |
|---|---|---|
| `split-tab-${n}` | works |  |
| `move-to-tab-${i}` | works |  |
| `account-filter-${n}` | works |  |
| `go-label-${i}` | works |  |
| `mark-done` | works |  |
| `unarchive` | works |  |
| `snooze` | works |  |
| `set-aside` | works |  |
| `star` | works |  |
| `read` | works |  |
| `trash` | works |  |
| `spam` | works |  |
| `select` | works |  |
| `select-all` | works |  |
| `extend-selection-down` | works |  |
| `extend-selection-up` | works |  |
| `move-to-folder` | works |  |
| `label` | works |  |
| `unsubscribe` | works |  |
| `unsubscribe-key` | works |  |
| `undo` | works |  |
| `next-thread` | works |  |
| `prev-thread` | works |  |
| `list-down` | works |  |
| `list-up` | works |  |
| `prev-thread-arrow` | works |  |
| `next-thread-arrow` | works |  |
| `open-thread` | works |  |
| `back` | works |  |
| `next-split` | works |  |
| `prev-split` | works |  |
| `find-in-conversation` | works |  |
| `toggle-expand-all` | works |  |
| `scroll-down` | works |  |
| `scroll-up` | works |  |
| `next-message` | works |  |
| `prev-message` | works |  |
| `go-inbox` | works |  |
| `go-starred` | works |  |
| `go-drafts` | works |  |
| `go-outbox` | works |  |
| `go-sent` | works |  |
| `go-done` | works |  |
| `go-snoozed` | works |  |
| `go-trash` | works |  |
| `go-spam` | works |  |
| `go-all` | works |  |
| `go-subscriptions` | works |  |
| `compose` | works |  |
| `reply` | works |  |
| `quote-selection` | works |  |
| `reply-all` | works |  |
| `forward` | works |  |
| `send` | works |  |
| `send-done` | works |  |
| `send-later` | works |  |
| `insert-snippet` | works |  |
| `instant-send` | works |  |
| `attach-files` | works |  |
| `discard-draft` | works |  |
| `ai-write` | works |  |
| `ai-proofread` | works |  |
| `ai-summarize` | works |  |
| `translate-message` | works |  |
| `ask-ai` | works |  |
| `copy-verification-code` | works |  |
| `relabel-auto` | works |  |
| `calendar-today` | works |  |
| `calendar-week` | works |  |
| `calendar-day-view` | works |  |
| `calendar-week-view` | works |  |
| `calendar-month-toggle` | works |  |
| `calendar-sidebar` | works |  |
| `calendar-back-inbox` | works |  |
| `create-event` | works |  |
| `calendar-prev` | works |  |
| `calendar-next` | works |  |
| `calendar-jump-today` | works |  |
| `join-next-meeting` | works |  |
| `share-availability` | works |  |
| `palette` | works |  |
| `search` | works |  |
| `search-find-key` | works |  |
| `view-from-sender` | works |  |
| `help` | works |  |
| `sync-now` | works |  |
| `open-settings` | works |  |
| `zoom-in` | works |  |
| `zoom-out` | works |  |
| `zoom-reset` | works |  |
| `open-ai-settings` | works |  |
| `open-account-settings` | works |  |
| `open-shortcut-settings` | works |  |
| `toggle-beta-ui` | not on a phone | The app has one look |
| `toggle-reading-pane` | not on a phone | The window's width decides, and the divider sets the size |
| `toggle-beta-full-width` | not on a phone | The divider does this |
| `toggle-sidebar` | not on a phone | There is no sidebar to toggle |
| `manage-snippets` | works |  |
| `manage-labels` | works |  |
| `edit-splits` | works |  |
| `split-by-sender` | works |  |
| `print-thread` | works |  |
| `print-message` | works |  |
| `create-rule-from-thread` | works |  |
| `theme-snow` | works |  |
| `theme-carbon` | works |  |
| `theme-system` | works |  |

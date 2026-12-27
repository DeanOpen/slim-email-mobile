# Parity with the desktop app

What the desktop can do, and whether this app does it. `test/parity.test.ts` reads this file: it fails when a
backend command has no row, when a row says "works" but nothing in the app reaches the command, or when one
marked "missing" has been built. A command counts as reached only if a function on the way from `src/` calls it.

- **works**: reachable by touch
- **missing**: still to build
- **in Settings**: still to build, on a Settings page
- **not on a phone**: can't exist there, with the reason

## Counts at the start (2026-12-27)

| | Total | Works | Missing | In Settings | Not on a phone |
|---|---|---|---|---|---|
| Backend commands | 152 | 50 | 35 | 43 | 24 |
| Command menu entries | 107 | 59 | 40 | 4 | 4 |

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
| `thread_unsubscribe_message` | missing | Reader: unsubscribe |
| `unsubscribe_message` | missing | Reader and Subscriptions |
| `sender_inbox_threads` | missing | After unsubscribing: archive the rest |
| `list_subscriptions` | missing | Subscriptions page |
| `get_attachment` | missing | Composer: forwarded files |
| `open_attachment` | works | Opens with the system; preview is still missing |
| `save_attachment` | missing | Reader: save or share a file |
| `open_logs_dir` | not on a phone | No file manager to show a folder in |
| `fetch_notice` | missing | App: project notice |
| `data_location_status` | not on a phone | The system decides where an app keeps its data |
| `data_location_usage` | not on a phone | The system decides where an app keeps its data |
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
| `preview_attachment` | missing | Reader: file preview |
| `list_folders` | works |  |
| `create_archive_folder` | missing | Inbox: account without an Archive folder |
| `perform_action` | works |  |
| `undo_last` | works |  |
| `cancel_send` | works |  |
| `send_now` | works |  |
| `save_draft` | works | Attachments keep only a file name until the native file picker exists |
| `get_draft` | missing | Composer and drafts in a conversation |
| `reopen_draft` | works |  |
| `delete_draft` | works |  |
| `queue_send` | works |  |
| `list_contacts` | works |  |
| `suggest_contacts` | works |  |
| `cancel_follow_up` | missing | Reader: reminder if nobody replies |
| `org_photos_status` | in Settings | Settings |
| `allow_org_photos` | in Settings | Settings |
| `last_sending_account` | missing | Composer: pick the right From |
| `search` | works |  |
| `explain_search` | works |  |
| `record_search_open` | works |  |
| `clear_search_history` | in Settings | Settings |
| `warm_search_embedding` | missing | Search |
| `list_snippets` | missing | Composer |
| `save_snippet` | in Settings | Settings |
| `delete_snippet` | in Settings | Settings |
| `use_snippet` | missing | Composer |
| `set_split_color` | in Settings | Settings |
| `list_splits` | works |  |
| `save_split` | in Settings | Settings |
| `delete_split` | in Settings | Settings |
| `find_matching_split` | missing | Inbox: tab for this sender |
| `move_to_tab` | missing | Inbox: move to a tab |
| `explain_route` | missing | Inbox: why it is in this tab |
| `preview_split_condition` | in Settings | Settings |
| `reorder_tabs` | in Settings | Settings |
| `list_labels` | works |  |
| `save_label` | in Settings | Settings |
| `delete_label` | in Settings | Settings |
| `restore_auto_labels` | in Settings | Settings |
| `sync_now` | works |  |
| `get_sync_status` | works |  |
| `unread_counts` | works |  |
| `tab_totals` | works |  |
| `relabel_auto` | in Settings | Settings |
| `reroute_all` | in Settings | Settings |
| `get_settings` | works |  |
| `sender_avatar` | works |  |
| `set_settings` | works |  |
| `export_settings` | in Settings | Settings |
| `inspect_settings_file` | in Settings | Settings |
| `import_settings` | in Settings | Settings |
| `print_page` | missing | Reader: print |
| `mcp_status` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_get_token` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_regenerate_token` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_activity` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_list_clients` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_client_snippet` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `mcp_install_client` | not on a phone | AI clients run on a computer and connect to the desktop app there |
| `list_events` | works |  |
| `events_for_message` | missing | Reader: invite card |
| `create_event` | works |  |
| `rsvp_event` | works |  |
| `update_event` | missing | Calendar: edit an event |
| `delete_event` | works |  |
| `connect_calendar` | in Settings | Settings |
| `disconnect_calendar` | in Settings | Settings |
| `create_teams_meeting` | missing | Calendar: event form |
| `list_calendars` | works |  |
| `set_calendar_enabled` | in Settings | Settings |
| `set_calendar_color` | in Settings | Settings |
| `set_default_calendar` | in Settings | Settings |
| `calendar_sync_now` | missing | Calendar and availability |
| `connect_contacts` | in Settings | Settings |
| `disconnect_contacts` | in Settings | Settings |
| `list_contact_servers` | in Settings | Settings |
| `set_address_book_enabled` | in Settings | Settings |
| `contacts_sync_now` | in Settings | Settings |
| `get_contact_card` | missing | Reader: contact |
| `list_calendar_logins` | in Settings | Settings |
| `take_pending_mailtos` | works |  |
| `ui_ready` | missing | App start: without it the first sync waits 60 seconds |
| `open_compose_window` | not on a phone | One window; the composer is a pane beside the email |
| `take_compose_payload` | not on a phone | Belongs to the separate compose window |
| `cinema_close` | not on a phone | Desktop intro window |
| `ai_status` | works |  |
| `latest_verification_code` | missing | Command menu and new mail |
| `ai_list_models` | in Settings | Settings |
| `ai_usage_stats` | in Settings | Settings |
| `email_stats` | in Settings | Settings |
| `ai_plan_automation` | in Settings | Settings |
| `set_rule_webhook_token` | in Settings | Settings |
| `has_rule_webhook_token` | in Settings | Settings |
| `test_rule_webhook` | in Settings | Settings |
| `set_ai_key` | works |  |
| `set_decision_key` | in Settings | Settings |
| `test_decision_provider` | in Settings | Settings |
| `create_category` | in Settings | Settings |
| `ai_command` | missing | Command menu |
| `ai_search_filter` | missing | Search: describe what you want |
| `ai_summarize` | missing | Reader |
| `ai_quick_replies` | missing | Reader |
| `ai_draft` | missing | Composer |
| `ai_translate` | missing | Reader and composer |
| `detect_language` | missing | Reader: offer to translate |
| `ai_draft_actions` | missing | Composer |
| `ai_proofread` | missing | Composer |
| `ai_signature` | in Settings | Settings |
| `ai_learn_voice` | in Settings | Settings |
| `assistant_send` | works |  |
| `assistant_stop` | works |  |
| `assistant_decide` | works |  |
| `assistant_list` | works |  |
| `assistant_get` | works |  |
| `assistant_rename` | works |  |
| `assistant_delete` | works |  |
| `embedding_status` | in Settings | Settings |
| `semantic_reindex` | in Settings | Settings |

## Command menu entries

| Name | Status | Note |
|---|---|---|
| `split-tab-${n}` | works |  |
| `move-to-tab-${i}` | missing |  |
| `account-filter-${n}` | works |  |
| `go-label-${i}` | missing |  |
| `mark-done` | works |  |
| `unarchive` | works |  |
| `snooze` | works |  |
| `set-aside` | missing |  |
| `star` | works |  |
| `read` | works |  |
| `trash` | works |  |
| `spam` | works |  |
| `select` | works |  |
| `select-all` | works |  |
| `extend-selection-down` | missing | Keyboard |
| `extend-selection-up` | missing | Keyboard |
| `move-to-folder` | missing |  |
| `label` | missing |  |
| `unsubscribe` | missing |  |
| `unsubscribe-key` | missing | Keyboard |
| `undo` | works |  |
| `next-thread` | works |  |
| `prev-thread` | works |  |
| `list-down` | missing | Keyboard: arrow keys |
| `list-up` | missing | Keyboard: arrow keys |
| `prev-thread-arrow` | works |  |
| `next-thread-arrow` | works |  |
| `open-thread` | works |  |
| `back` | works |  |
| `next-split` | works |  |
| `prev-split` | works |  |
| `find-in-conversation` | missing |  |
| `toggle-expand-all` | missing |  |
| `scroll-down` | missing | Keyboard |
| `scroll-up` | missing | Keyboard |
| `next-message` | missing | Keyboard |
| `prev-message` | missing | Keyboard |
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
| `go-subscriptions` | missing |  |
| `compose` | works |  |
| `reply` | works |  |
| `quote-selection` | missing |  |
| `reply-all` | works |  |
| `forward` | works |  |
| `send` | works |  |
| `send-done` | missing |  |
| `send-later` | works |  |
| `insert-snippet` | missing |  |
| `instant-send` | works |  |
| `attach-files` | missing | Adds the name, not the file |
| `discard-draft` | works |  |
| `ai-write` | missing |  |
| `ai-proofread` | missing |  |
| `ai-summarize` | missing |  |
| `translate-message` | missing |  |
| `ask-ai` | works |  |
| `copy-verification-code` | missing |  |
| `relabel-auto` | in Settings | Settings |
| `calendar-today` | works |  |
| `calendar-week` | works |  |
| `calendar-day-view` | works |  |
| `calendar-week-view` | works |  |
| `calendar-month-toggle` | missing |  |
| `calendar-sidebar` | missing | Choosing which calendars show |
| `calendar-back-inbox` | works |  |
| `create-event` | works |  |
| `calendar-prev` | works |  |
| `calendar-next` | works |  |
| `calendar-jump-today` | works |  |
| `join-next-meeting` | missing |  |
| `share-availability` | missing |  |
| `palette` | missing |  |
| `search` | works |  |
| `search-find-key` | missing | Keyboard |
| `view-from-sender` | missing |  |
| `help` | missing |  |
| `sync-now` | works |  |
| `open-settings` | works |  |
| `zoom-in` | works |  |
| `zoom-out` | works |  |
| `zoom-reset` | works |  |
| `open-ai-settings` | works |  |
| `open-account-settings` | works |  |
| `open-shortcut-settings` | missing |  |
| `toggle-beta-ui` | not on a phone | The app has one look |
| `toggle-reading-pane` | not on a phone | The window's width decides, and the divider sets the size |
| `toggle-beta-full-width` | not on a phone | The divider does this |
| `toggle-sidebar` | not on a phone | There is no sidebar to toggle |
| `manage-snippets` | in Settings | Settings |
| `manage-labels` | in Settings | Settings |
| `edit-splits` | in Settings | Settings |
| `split-by-sender` | missing |  |
| `print-thread` | missing |  |
| `print-message` | missing |  |
| `create-rule-from-thread` | missing |  |
| `theme-snow` | works |  |
| `theme-carbon` | works |  |
| `theme-system` | works |  |

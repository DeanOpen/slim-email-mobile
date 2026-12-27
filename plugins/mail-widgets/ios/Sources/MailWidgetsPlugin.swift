import SwiftRs
import Tauri
import UIKit
import WebKit
import WidgetKit

class UpdateArgs: Decodable {
  let snapshot: String
}

/// Writes what the widgets draw from. The widgets themselves are in `ios-widgets`,
/// and read the same file from the folder both share.
class MailWidgetsPlugin: Plugin {
  static let group = "group.com.deanoss.slimmail"

  @objc public func update(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(UpdateArgs.self)
    guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.group) else {
      invoke.reject("The widgets' folder is missing")
      return
    }
    // Names and subjects: unreadable until the phone is first unlocked, and left out of backups.
    var file = folder.appendingPathComponent("widgets.json")
    try Data(args.snapshot.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? file.setResourceValues(values)
    WidgetCenter.shared.reloadAllTimelines()
    invoke.resolve()
  }
}

@_cdecl("init_plugin_mail_widgets")
func initPlugin() -> Plugin {
  MailWidgetsPlugin()
}

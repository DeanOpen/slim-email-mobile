import Security
import SwiftRs
import Tauri
import UIKit
import WebKit

struct NameArgs: Decodable {
  let name: String
}

struct SecretArgs: Decodable {
  let name: String
  let value: String
}

struct FileArgs: Decodable {
  let path: String
  let mime: String?
}

struct About: Encodable {
  let name: String
  let data: String
  let cache: String
}

struct ReadSecret: Encodable {
  let value: String?
  let lost: Bool
}

struct Allowed: Encodable {
  let allowed: Bool
}

/// Secrets in the keychain, on this device only: not in iCloud and in no backup.
/// Readable after the first unlock, because mail also syncs with the screen locked.
enum Keychain {
  static let service = "email.slim.app.secrets"

  struct Failed: Error {}

  static func entry(_ name: String?) -> [CFString: Any] {
    var query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service]
    if let name { query[kSecAttrAccount] = name }
    return query
  }

  static func read(_ name: String) throws -> String? {
    var query = entry(name)
    query[kSecReturnData] = true
    var found: CFTypeRef?
    switch SecItemCopyMatching(query as CFDictionary, &found) {
    case errSecSuccess:
      guard let data = found as? Data, let text = String(data: data, encoding: .utf8) else { throw Failed() }
      return text
    case errSecItemNotFound: return nil
    default: throw Failed()
    }
  }

  static func save(_ name: String, _ value: String) throws {
    let kept: [CFString: Any] = [
      kSecValueData: Data(value.utf8),
      kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    var status = SecItemUpdate(entry(name) as CFDictionary, kept as CFDictionary)
    if status == errSecItemNotFound {
      status = SecItemAdd(entry(name).merging(kept) { $1 } as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw Failed() }
  }

  static func remove(_ name: String?) throws {
    let status = SecItemDelete(entry(name) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw Failed() }
  }
}

class PhonePlugin: Plugin {
  @objc func about(_ invoke: Invoke) throws {
    let files = FileManager.default
    var data = try files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("mail", isDirectory: true)
    try files.createDirectory(
      at: data, withIntermediateDirectories: true,
      attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
    var outside = URLResourceValues()
    outside.isExcludedFromBackup = true
    try data.setResourceValues(outside)
    let cache = try files.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    // Files other apps were shown last time.
    try? files.removeItem(at: cache.appendingPathComponent("open"))
    DispatchQueue.main.async {
      invoke.resolve(About(name: UIDevice.current.name, data: data.path, cache: cache.path))
    }
  }

  // Failures say nothing of the reason: it could quote a secret.

  @objc func readSecret(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(NameArgs.self)
    do {
      invoke.resolve(ReadSecret(value: try Keychain.read(args.name), lost: false))
    } catch { invoke.reject("keychain") }
  }

  @objc func saveSecret(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(SecretArgs.self)
    do {
      try Keychain.save(args.name, args.value)
      invoke.resolve()
    } catch { invoke.reject("keychain") }
  }

  @objc func removeSecret(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(NameArgs.self)
    do {
      try Keychain.remove(args.name)
      invoke.resolve()
    } catch { invoke.reject("keychain") }
  }

  @objc func clearSecrets(_ invoke: Invoke) {
    do {
      try Keychain.remove(nil)
      invoke.resolve()
    } catch { invoke.reject("keychain") }
  }

  /// The share sheet does both: it shows a preview and offers the apps that open such a file.
  private func hand(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(FileArgs.self)
    DispatchQueue.main.async {
      guard let screen = self.manager.viewController else { return invoke.reject("no window") }
      let sheet = UIActivityViewController(activityItems: [URL(fileURLWithPath: args.path)], applicationActivities: nil)
      // An iPad shows it as a bubble, which needs a place to point at.
      sheet.popoverPresentationController?.sourceView = screen.view
      sheet.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.midY, width: 0, height: 0)
      sheet.popoverPresentationController?.permittedArrowDirections = []
      screen.present(sheet, animated: true)
      invoke.resolve()
    }
  }

  @objc func openFile(_ invoke: Invoke) throws { try hand(invoke) }
  @objc func shareFile(_ invoke: Invoke) throws { try hand(invoke) }
  @objc func writeOut(_ invoke: Invoke) { invoke.reject("the share sheet saves files here") }

  // The system asks by itself at the first connection.
  @objc func localNetwork(_ invoke: Invoke) { invoke.resolve(Allowed(allowed: true)) }
  @objc func askLocalNetwork(_ invoke: Invoke) { invoke.resolve(Allowed(allowed: true)) }
}

@_cdecl("init_plugin_phone")
func initPlugin() -> Plugin {
  return PhonePlugin()
}

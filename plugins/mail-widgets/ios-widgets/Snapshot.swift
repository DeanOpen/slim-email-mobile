import Foundation
import WidgetKit

struct Mail: Decodable, Identifiable {
  let id: Int
  let from: String
  let subject: String
  let at: Double
  let unread: Bool
}

struct Event: Decodable {
  let title: String
  let place: String
  let start: Double
  let end: Double
  let allDay: Bool
}

/// The last thing the app told the widgets (`src/native/widgets.ts`).
struct Snapshot: Decodable {
  var unread = 0
  var content = true
  var mails: [Mail] = []
  var events: [Event] = []
  var words: [String: String] = [:]

  static func read() -> Snapshot {
    guard
      let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.deanoss.slimmail"),
      let data = try? Data(contentsOf: folder.appendingPathComponent("widgets.json")),
      let snapshot = try? JSONDecoder().decode(Snapshot.self, from: data)
    else { return Snapshot() }
    return snapshot
  }

  /// In the language chosen in the app; the system's until the app has run once.
  func word(_ key: String) -> String {
    words[key] ?? NSLocalizedString(key, comment: "")
  }

  static let sample: Snapshot = {
    let now = Date().timeIntervalSince1970 * 1000
    return Snapshot(
      unread: 3,
      mails: [
        Mail(id: 1, from: "Maya Lindqvist", subject: "Studio visit on Thursday", at: now, unread: true),
        Mail(id: 2, from: "Tomas Reyes", subject: "Photos from the workshop", at: now, unread: false),
        Mail(id: 3, from: "Priya Raman", subject: "Notes for the next chapter", at: now, unread: false),
      ],
      events: [Event(title: "Studio visit", place: "Harbour 12", start: now + 3_600_000, end: now + 7_200_000, allDay: false)])
  }()
}

struct Entry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot

  var events: [Event] { snapshot.events.filter { $0.end > date.timeIntervalSince1970 * 1000 } }
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: .now, snapshot: .sample) }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(Entry(date: .now, snapshot: context.isPreview ? .sample : .read()))
  }

  /// The app asks for a new timeline whenever something changes. In between, events that end drop out by themselves.
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let snapshot = Snapshot.read()
    let now = Date()
    let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86_400))
    let ends = snapshot.events.map { Date(timeIntervalSince1970: $0.end / 1000) }.filter { $0 > now && $0 < midnight }
    let moments = [now] + Array(Set(ends)).sorted().prefix(20) + [midnight]
    completion(Timeline(entries: moments.map { Entry(date: $0, snapshot: snapshot) }, policy: .atEnd))
  }
}

import SwiftUI
import WidgetKit

@main
struct SlimEmailWidgets: WidgetBundle {
  var body: some Widget {
    InboxWidget()
    AgendaWidget()
    UnreadWidget()
    ActionsWidget()
    ComposeWidget()
  }
}

private func place(_ path: String) -> URL { URL(string: "slimemail://\(path)")! }
private func date(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }
private func shortTime(_ ms: Double) -> String {
  let day = date(ms)
  return Calendar.current.isDateInToday(day)
    ? day.formatted(date: .omitted, time: .shortened)
    : day.formatted(.dateTime.day().month(.abbreviated))
}

extension Color {
  static let brand = Color("AccentColor")
}

extension View {
  /// Tinted and clear home screens draw their own background, so this one steps aside there.
  func card() -> some View { containerBackground(for: .widget) { Color("WidgetBackground") } }
}

private struct Header<Action: View>: View {
  let title: String
  var count = 0
  let to: String
  @ViewBuilder let action: Action

  var body: some View {
    HStack(spacing: 6) {
      Link(destination: place(to)) {
        HStack(spacing: 6) {
          Text(title).font(.subheadline.weight(.semibold)).lineLimit(1)
          if count > 0 {
            Text(count, format: .number).font(.caption.weight(.semibold)).monospacedDigit().foregroundStyle(Color.brand).widgetAccentable()
          }
        }
      }
      Spacer(minLength: 0)
      action
    }
  }
}

private struct IconLink: View {
  let icon: String
  let label: String
  let to: String

  var body: some View {
    Link(destination: place(to)) {
      Image(systemName: icon).font(.body.weight(.medium)).foregroundStyle(Color.brand).widgetAccentable().frame(width: 32, height: 28)
    }
    .accessibilityLabel(label)
  }
}

private struct Quiet: View {
  let text: String
  var body: some View {
    Text(text).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center).frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

private struct MailRow: View {
  let mail: Mail

  var body: some View {
    HStack(spacing: 8) {
      Circle().fill(Color.brand).frame(width: 6, height: 6).opacity(mail.unread ? 1 : 0).widgetAccentable()
      VStack(alignment: .leading, spacing: 1) {
        HStack(alignment: .firstTextBaseline) {
          Text(mail.from).font(.footnote.weight(mail.unread ? .semibold : .medium)).lineLimit(1)
          Spacer(minLength: 4)
          Text(shortTime(mail.at)).font(.caption2).monospacedDigit().foregroundStyle(.secondary)
        }
        Text(mail.subject).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
    }
    .privacySensitive()
    .accessibilityElement(children: .combine)
  }
}

private struct EventRow: View {
  let event: Event
  let allDay: String

  var body: some View {
    HStack(spacing: 8) {
      Capsule().fill(Color.brand).frame(width: 3).widgetAccentable()
      VStack(alignment: .leading, spacing: 1) {
        Text(event.title).font(.footnote.weight(.semibold)).lineLimit(1)
        Text([when, event.place].filter { !$0.isEmpty }.joined(separator: ", ")).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      Spacer(minLength: 0)
    }
    .fixedSize(horizontal: false, vertical: true)
    .privacySensitive()
    .accessibilityElement(children: .combine)
  }

  private var when: String {
    let start = date(event.start)
    let day = Calendar.current.isDateInToday(start) || start < .now ? "" : start.formatted(.dateTime.weekday(.abbreviated)) + " "
    return day + (event.allDay ? allDay : start.formatted(date: .omitted, time: .shortened))
  }
}

// MARK: - Inbox

struct InboxWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "inbox", provider: Provider()) { InboxView(entry: $0).card() }
      .configurationDisplayName("widget.inbox")
      .description("widget.inbox.about")
      .supportedFamilies([.systemMedium, .systemLarge, .systemExtraLarge, .accessoryRectangular])
  }
}

private struct InboxView: View {
  @Environment(\.widgetFamily) private var family
  let entry: Entry

  var body: some View {
    let snapshot = entry.snapshot
    if family == .accessoryRectangular {
      VStack(alignment: .leading) {
        if let mail = snapshot.mails.first {
          Text(mail.from).font(.headline).lineLimit(1).widgetAccentable()
          Text(mail.subject).lineLimit(2)
        } else {
          Text(verbatim: "\(snapshot.word("unread")): \(snapshot.unread)")
        }
      }
      .privacySensitive()
      .frame(maxWidth: .infinity, alignment: .leading)
      .widgetURL(snapshot.mails.first.map { place("thread/\($0.id)") } ?? place("inbox"))
    } else {
      VStack(alignment: .leading, spacing: 6) {
        Header(title: snapshot.word("inbox"), count: snapshot.unread, to: "inbox") {
          IconLink(icon: "magnifyingglass", label: snapshot.word("search"), to: "search")
          IconLink(icon: "square.and.pencil", label: snapshot.word("compose"), to: "compose")
        }
        if snapshot.mails.isEmpty {
          Quiet(text: snapshot.word(snapshot.content ? "noMail" : "hidden"))
        } else {
          ForEach(snapshot.mails.prefix(family == .systemMedium ? 3 : 8)) { mail in
            Link(destination: place("thread/\(mail.id)")) { MailRow(mail: mail) }
          }
          Spacer(minLength: 0)
        }
      }
    }
  }
}

// MARK: - Calendar

struct AgendaWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "agenda", provider: Provider()) { AgendaView(entry: $0).card() }
      .configurationDisplayName("widget.agenda")
      .description("widget.agenda.about")
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
  }
}

private struct AgendaView: View {
  @Environment(\.widgetFamily) private var family
  let entry: Entry

  var body: some View {
    let snapshot = entry.snapshot
    let events = entry.events
    let quiet = snapshot.word(snapshot.content ? "noEvents" : "hidden")
    switch family {
    case .accessoryInline:
      Label(events.first?.title ?? quiet, systemImage: "calendar").privacySensitive().widgetURL(place("calendar"))
    case .accessoryRectangular:
      Group {
        if let event = events.first { EventRow(event: event, allDay: snapshot.word("allDay")) } else { Text(quiet) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .widgetURL(place("calendar"))
    default:
      VStack(alignment: .leading, spacing: 8) {
        Header(title: entry.date.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated)), to: "calendar") {
          if family != .systemSmall { IconLink(icon: "plus", label: snapshot.word("newEvent"), to: "event") }
        }
        if events.isEmpty {
          Quiet(text: quiet)
        } else {
          ForEach(Array(events.prefix(family == .systemLarge ? 7 : 3).enumerated()), id: \.offset) { _, event in
            Link(destination: place("calendar/\(Int(event.start))")) { EventRow(event: event, allDay: snapshot.word("allDay")) }
          }
          Spacer(minLength: 0)
        }
      }
      .widgetURL(place("calendar"))
    }
  }
}

// MARK: - Unread

struct UnreadWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "unread", provider: Provider()) { UnreadView(snapshot: $0.snapshot).card() }
      .configurationDisplayName("widget.unread")
      .description("widget.unread.about")
      .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryInline])
  }
}

private struct UnreadView: View {
  @Environment(\.widgetFamily) private var family
  let snapshot: Snapshot

  var body: some View {
    Group {
      switch family {
      case .accessoryInline:
        Label("\(snapshot.unread)", systemImage: "envelope")
      case .accessoryCircular:
        ZStack {
          AccessoryWidgetBackground()
          VStack(spacing: 0) {
            Image(systemName: "envelope.fill").font(.caption).widgetAccentable()
            Text(snapshot.unread, format: .number).font(.title3.weight(.semibold)).monospacedDigit().minimumScaleFactor(0.6)
          }
        }
      default:
        VStack(alignment: .leading) {
          Image(systemName: "envelope.fill").font(.title3).foregroundStyle(Color.brand).widgetAccentable()
          Spacer()
          Text(snapshot.unread, format: .number).font(.system(size: 44, weight: .semibold, design: .rounded)).monospacedDigit().minimumScaleFactor(0.5).lineLimit(1)
          Text(snapshot.word("unread")).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .widgetURL(place("inbox"))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(snapshot.word("unread")): \(snapshot.unread)")
  }
}

// MARK: - Actions

struct ActionsWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "actions", provider: Provider()) { ActionsView(snapshot: $0.snapshot).card() }
      .configurationDisplayName("widget.actions")
      .description("widget.actions.about")
      .supportedFamilies([.systemMedium])
  }
}

private struct ActionsView: View {
  let snapshot: Snapshot

  var body: some View {
    HStack(spacing: 10) {
      tile("square.and.pencil", "compose", to: "compose")
      tile("magnifyingglass", "search", to: "search")
      tile("calendar", "calendar", to: "calendar")
      tile("calendar.badge.plus", "newEvent", to: "event")
    }
  }

  private func tile(_ icon: String, _ word: String, to path: String) -> some View {
    Link(destination: place(path)) {
      VStack(spacing: 8) {
        Image(systemName: icon).font(.title2).foregroundStyle(Color.brand).widgetAccentable().frame(height: 28)
        Text(snapshot.word(word)).font(.caption2.weight(.medium)).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.8).frame(height: 28, alignment: .top)
      }
      .padding(.top, 14)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(.quaternary.opacity(0.6), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
  }
}

/// One tap from the lock screen to a new email.
struct ComposeWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "compose", provider: Provider()) { entry in
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "square.and.pencil").font(.title2.weight(.medium)).widgetAccentable()
      }
      .widgetURL(place("compose"))
      .accessibilityLabel(entry.snapshot.word("compose"))
      .card()
    }
    .configurationDisplayName("compose")
    .description("widget.compose.about")
    .supportedFamilies([.accessoryCircular])
  }
}

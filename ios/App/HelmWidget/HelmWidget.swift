import WidgetKit
import SwiftUI

// MARK: - Shared Snapshot Model (written by WidgetBridgePlugin via App Group)

private let helmAppGroup = "group.app.holdthehelm.ios"
private let helmSnapshotKey = "helm_widget_snapshot"

struct HelmWidgetTask: Codable, Identifiable {
    let id: String
    let title: String
    let dueTime: String?
    let must: Bool
}

struct HelmWidgetSnapshot: Codable {
    let day: String
    let focus: String
    let dueTodayCount: Int
    let lateCount: Int
    let topTasks: [HelmWidgetTask]
    let updatedAt: String

    static let placeholder = HelmWidgetSnapshot(
        day: "Today",
        focus: "Stay calm and focused on what matters.",
        dueTodayCount: 3,
        lateCount: 0,
        topTasks: [
            HelmWidgetTask(id: "1", title: "Morning devotional", dueTime: "07:30", must: true),
            HelmWidgetTask(id: "2", title: "Review today's plan", dueTime: "09:00", must: false),
            HelmWidgetTask(id: "3", title: "Family dinner", dueTime: "18:00", must: false),
        ],
        updatedAt: ""
    )

    static func load() -> HelmWidgetSnapshot {
        guard
            let defaults = UserDefaults(suiteName: helmAppGroup),
            let raw = defaults.string(forKey: helmSnapshotKey),
            let data = raw.data(using: .utf8),
            let decoded = try? JSONDecoder().decode(HelmWidgetSnapshot.self, from: data)
        else {
            return .placeholder
        }
        return decoded
    }
}

// MARK: - Timeline Provider

struct HelmEntry: TimelineEntry {
    let date: Date
    let snapshot: HelmWidgetSnapshot
}

struct HelmProvider: TimelineProvider {
    func placeholder(in context: Context) -> HelmEntry {
        HelmEntry(date: Date(), snapshot: .placeholder)
    }

    func getSnapshot(in context: Context, completion: @escaping (HelmEntry) -> Void) {
        completion(HelmEntry(date: Date(), snapshot: HelmWidgetSnapshot.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HelmEntry>) -> Void) {
        let entry = HelmEntry(date: Date(), snapshot: HelmWidgetSnapshot.load())
        let nextRefresh = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }
}

// MARK: - Visual Styling

private extension Color {
    static let helmNavyTop = Color(red: 17 / 255, green: 61 / 255, blue: 115 / 255)      // #113D73
    static let helmNavyBottom = Color(red: 10 / 255, green: 34 / 255, blue: 61 / 255)    // #0A223D
    static let helmSky = Color(red: 156 / 255, green: 207 / 255, blue: 255 / 255)        // #9CCFFF
    static let helmAmber = Color(red: 245 / 255, green: 158 / 255, blue: 11 / 255)
    static let helmRose = Color(red: 252 / 255, green: 165 / 255, blue: 165 / 255)
}

private var helmGradient: LinearGradient {
    LinearGradient(
        colors: [.helmNavyTop, .helmNavyBottom],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
}

// MARK: - Home Screen Widget (Small & Medium Quick Access)

struct HelmTodayWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: HelmEntry

    var body: some View {
        switch family {
        case .systemSmall:
            smallView
        default:
            mediumQuickAccessView
        }
    }

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: "safari.fill")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Color.helmSky)
                Text("HELM")
                    .font(.system(size: 10, weight: .bold))
                    .tracking(1.2)
                    .foregroundStyle(Color.helmSky)
                Spacer()
                Text("\(entry.snapshot.dueTodayCount)")
                    .font(.system(size: 20, weight: .bold, design: .rounded))
                    .foregroundStyle(.white)
            }

            Spacer(minLength: 2)

            Text(entry.snapshot.focus.isEmpty ? "Today's plan" : entry.snapshot.focus)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(.white)
                .lineLimit(3)

            Spacer(minLength: 2)

            HStack(spacing: 6) {
                Text(entry.snapshot.dueTodayCount == 1 ? "1 due today" : "\(entry.snapshot.dueTodayCount) due today")
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(.white.opacity(0.8))
                if entry.snapshot.lateCount > 0 {
                    Text("· \(entry.snapshot.lateCount) late")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(Color.helmRose)
                }
            }
        }
        .padding(14)
        .widgetURL(URL(string: "app.holdthehelm.ios://helm"))
        .containerBackground(for: .widget) { helmGradient }
    }

    private var mediumQuickAccessView: some View {
        HStack(spacing: 12) {
            // Left: Today's focus + top 3 due tasks
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 5) {
                    Image(systemName: "safari.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Color.helmSky)
                    Text("TODAY")
                        .font(.system(size: 10, weight: .bold))
                        .tracking(1.1)
                        .foregroundStyle(Color.helmSky)
                    Spacer()
                    Text("\(entry.snapshot.dueTodayCount) due")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(.white.opacity(0.8))
                }

                if !entry.snapshot.focus.isEmpty {
                    Text(entry.snapshot.focus)
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                }

                if entry.snapshot.topTasks.isEmpty {
                    Text("All clear for today.")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(.white.opacity(0.75))
                        .padding(.top, 2)
                } else {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(entry.snapshot.topTasks.prefix(3)) { task in
                            HStack(spacing: 5) {
                                Image(systemName: task.must ? "star.fill" : "circle")
                                    .font(.system(size: 9, weight: .semibold))
                                    .foregroundStyle(task.must ? Color.helmAmber : .white.opacity(0.6))
                                Text(task.title)
                                    .font(.system(size: 11.5, weight: .medium))
                                    .foregroundStyle(.white.opacity(0.95))
                                    .lineLimit(1)
                            }
                        }
                    }
                    .padding(.top, 1)
                }

                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            // Right: 3 one-tap Quick Access buttons (Speak to Pilot, Add task, Devotional)
            VStack(spacing: 6) {
                QuickActionPill(
                    title: "Speak to Pilot",
                    icon: "mic.fill",
                    url: "app.holdthehelm.ios://voice",
                    emphasized: true
                )
                QuickActionPill(
                    title: "Add task",
                    icon: "plus.circle.fill",
                    url: "app.holdthehelm.ios://capture",
                    emphasized: false
                )
                QuickActionPill(
                    title: "Devotional",
                    icon: "book.closed.fill",
                    url: "app.holdthehelm.ios://devotional",
                    emphasized: false
                )
            }
            .frame(width: 126)
        }
        .padding(14)
        .widgetURL(URL(string: "app.holdthehelm.ios://helm"))
        .containerBackground(for: .widget) { helmGradient }
    }
}

private struct QuickActionPill: View {
    let title: String
    let icon: String
    let url: String
    let emphasized: Bool

    var body: some View {
        Link(destination: URL(string: url)!) {
            HStack(spacing: 6) {
                Image(systemName: icon)
                    .font(.system(size: 12, weight: .semibold))
                Text(title)
                    .font(.system(size: 11.5, weight: .semibold))
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .foregroundStyle(emphasized ? Color.helmNavyBottom : .white)
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(
                RoundedRectangle(cornerRadius: 11, style: .continuous)
                    .fill(emphasized ? Color.white : Color.white.opacity(0.14))
            )
        }
    }
}

struct HelmTodayWidget: Widget {
    let kind: String = "HelmTodayWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: HelmProvider()) { entry in
            HelmTodayWidgetView(entry: entry)
        }
        .configurationDisplayName("helm. Quick Access")
        .description("See today's focus and tasks, and jump straight into Pilot Voice, Add task, or Devotional.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

// MARK: - Lock Screen Quick Launch Widgets

struct HelmVoiceLockWidget: Widget {
    let kind: String = "HelmVoiceLockWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: HelmProvider()) { _ in
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "mic.fill")
                    .font(.system(size: 20, weight: .semibold))
            }
            .widgetURL(URL(string: "app.holdthehelm.ios://voice"))
            .containerBackground(for: .widget) { Color.clear }
        }
        .configurationDisplayName("Speak to Pilot")
        .description("Start talking to Helm right from your Lock Screen.")
        .supportedFamilies([.accessoryCircular])
    }
}

struct HelmCaptureLockWidget: Widget {
    let kind: String = "HelmCaptureLockWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: HelmProvider()) { entry in
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 1) {
                    Image(systemName: "plus")
                        .font(.system(size: 16, weight: .bold))
                    Text("\(entry.snapshot.dueTodayCount)")
                        .font(.system(size: 10, weight: .semibold, design: .rounded))
                }
            }
            .widgetURL(URL(string: "app.holdthehelm.ios://capture"))
            .containerBackground(for: .widget) { Color.clear }
        }
        .configurationDisplayName("Quick Capture")
        .description("Add a task to Helm right from your Lock Screen.")
        .supportedFamilies([.accessoryCircular])
    }
}

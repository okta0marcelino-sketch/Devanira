import Shared
import SwiftUI

@main
struct ProspectraApp: App {
    @StateObject private var session = Session()
    var body: some Scene {
        WindowGroup { Root().environmentObject(session).tint(.brand).foregroundStyle(Color.ink) }
    }
}

enum Tab: String { case home, discover, agents, inbox, you }

struct Root: View {
    @EnvironmentObject private var session: Session
    @State private var tab = Tab.home
    @State private var review = false
    @StateObject private var me = Load<Me>()

    private var space: Space? { me.data?.workspaces.first { $0.id == session.client.workspace } }

    var body: some View {
        Group {
            if !session.signedIn { SignIn() }
            else if let user = me.data, let space {
                TabView(selection: $tab) {
                    Home(me: user, space: space, review: $review, tab: $tab).tabItem { Label(session.t("Home"), systemImage: "house") }.tag(Tab.home)
                    Discover(space: space).tabItem { Label(session.t("Discover"), systemImage: "safari") }.tag(Tab.discover)
                    Agents(space: space).tabItem { Label(session.t("Agents"), systemImage: "gearshape.2") }.tag(Tab.agents)
                    Inbox(space: space).tabItem { Label(session.t("Inbox"), systemImage: "tray") }.tag(Tab.inbox)
                    You(me: user, space: space).tabItem { Label(session.t("You"), systemImage: "person.crop.circle") }.tag(Tab.you)
                }
                .id(space.id) // nothing of another workspace stays on the screen
            } else if me.data != nil {
                ContentUnavailableView(session.t("Set up your business first"), systemImage: "building.2", description: Text(session.t("Open Prospectra in a browser once to describe your business. After that everything is here.")))
            } else { Page(title: "Prospectra", load: me, reload: read) { _ in EmptyView() } }
        }
        .background(Color.canvas)
        .task(id: "\(session.signedIn)\(session.workspace ?? "")") { if session.signedIn { await read() } }
        .onOpenURL { url in // only ever chooses one of our screens
            guard url.scheme == "prospectra" else { return }
            review = url.lastPathComponent == "review"
            tab = Tab(rawValue: url.lastPathComponent) ?? .home
        }
        .alert(session.said ?? "", isPresented: Binding(get: { session.said != nil }, set: { if !$0 { session.said = nil } })) { Button("OK") {} }
    }

    private func read() async { await me.run(session) { try await session.client.me() } }
}

/// A scrolling page: title, state of the data, then the content.
struct Page<T: AnyObject, Content: View>: View {
    @EnvironmentObject private var session: Session
    let title: String
    var intro: String?
    @ObservedObject var load: Load<T>
    let reload: () async -> Void
    @ViewBuilder let content: (T) -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text(title).font(.editorial).accessibilityAddTraits(.isHeader)
                if let intro { Text(intro).foregroundStyle(Color.slate) }
                if let at = load.savedAt { Note(text: session.t("You are offline. This is what you saw on {when}.", ["when": session.moment(at)])) }
                if let data = load.data {
                    if let e = load.error { Note(text: session.t(e.message ?? ""), bad: true) }
                    content(data)
                } else if let e = load.error {
                    Text(session.t(e.offline ? "You are offline" : e.status == 403 ? "You have no access to this" : e.status == 404 ? "This is not here" : "This did not load")).font(.chapter)
                    Text(session.t(e.offline ? "Nothing is saved for this screen yet. Connect and try again." : e.message ?? "")).foregroundStyle(Color.slate)
                    Button(session.t("Try again")) { Task { await reload() } }.buttonStyle(Quiet())
                } else { ProgressView().accessibilityLabel(session.t("Loading")) }
            }
            .frame(maxWidth: 720, alignment: .leading).padding(20).frame(maxWidth: .infinity)
        }
        .background(Color.canvas)
        .refreshable { await reload() }
    }
}

struct Entry: View {
    let title: String
    var subtitle: String?
    var score: String?
    var tags: [Tag] = []
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) {
            if let score { Text(score).font(.chapter).monospacedDigit().frame(minWidth: 34, alignment: .leading) }
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.body.weight(.medium)).multilineTextAlignment(.leading)
                if let subtitle, !subtitle.isEmpty { Text(subtitle).font(.subheadline).foregroundStyle(Color.slate) }
                if !tags.isEmpty { HStack { ForEach(tags.indices, id: \.self) { tags[$0] } } }
            }
        }
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading).contentShape(Rectangle())
    }
}

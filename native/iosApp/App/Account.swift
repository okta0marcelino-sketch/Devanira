import Shared
import SwiftUI
import WatchConnectivity

struct SignIn: View {
    @EnvironmentObject private var session: Session
    @State private var email = ""
    @State private var password = ""
    @State private var server = ""
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Prospectra").font(.chapter).foregroundStyle(Color.brand)
                Text(session.t("Sign in")).font(.editorial).accessibilityAddTraits(.isHeader)
                TextField(session.t("Email address"), text: $email).textContentType(.username).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                SecureField(session.t("Password"), text: $password).textContentType(.password)
                TextField(session.t("Server address"), text: $server).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                Button(session.t("Sign in")) { Task { await enter() } }.buttonStyle(Primary()).disabled(busy || email.isEmpty || password.isEmpty)
                Link(session.t("Forgot your password?"), destination: URL(string: session.client.origin + "/forgot")!)
                Link(session.t("Create an account"), destination: URL(string: session.client.origin + "/register")!)
                Link(session.t("Privacy"), destination: URL(string: session.client.origin + "/privacy")!)
            }
            .textFieldStyle(.roundedBorder).frame(maxWidth: 420).padding(24).frame(maxWidth: .infinity)
        }
        .background(Color.canvas)
        .onAppear { server = session.client.origin.replacingOccurrences(of: "https://", with: "") }
    }

    private func enter() async {
        guard session.client.connect(address: server) else { session.said = session.t("Use an address like prospectra.example.com."); return }
        busy = true
        if await session.act({ try await session.client.signIn(email: email, password: password, device: UIDevice.current.model) }) { password = ""; session.signedIn = true }
        busy = false
    }
}

struct You: View {
    @EnvironmentObject private var session: Session
    let me: Me
    let space: Space
    @StateObject private var load = Load<NoticeList>()
    @State private var deleting = false

    var body: some View {
        Page(title: me.name, intro: me.email, load: load, reload: read) { n in
            Text(session.t("Notifications")).font(.chapter).padding(.top, 12)
            if n.items.isEmpty { Text(session.t("Nothing yet.")).foregroundStyle(Color.slate) }
            ForEach(n.items.prefix(8), id: \.id) { Entry(title: session.t(DictionaryKt.events[$0.kind] ?? $0.kind), subtitle: session.moment($0.createdAt)) }
            if n.unread > 0 { Button(session.t("Mark all as read")) { Task { await session.act { try await session.client.readNotices() }; await read() } }.buttonStyle(Quiet()) }
            if me.workspaces.count > 1 {
                Picker(session.t("Workspace"), selection: Binding(get: { space.id }, set: { session.client.workspace = $0; session.workspace = $0 })) { ForEach(me.workspaces, id: \.id) { Text($0.name).tag($0.id) } }
            }
            Picker(session.t("Language"), selection: $session.locale) { Text("English").tag("en"); Text("Bahasa Indonesia").tag("id") }
            if WCSession.isSupported() && WatchLink.shared.ready {
                Text(session.t("Watch")).font(.chapter).padding(.top, 12)
                Button(session.t("Connect the watch")) { Task { await session.act("The watch is connected.") { try await WatchLink.shared.connect(session) } } }.buttonStyle(Quiet())
            }
            Text(session.t("Account")).font(.chapter).padding(.top, 12)
            Link(session.t("Privacy"), destination: URL(string: session.client.origin + "/privacy")!)
            Button(session.t("Sign out")) { Task { try? await session.client.signOut(); session.signedIn = false } }.buttonStyle(Quiet())
            Button(session.t("Delete account"), role: .destructive) { deleting = true }.foregroundStyle(Color.wine)
        }
        .task { await read() }
        .confirmationDialog(session.t("Your account and its sessions are removed for good. Workspaces you own alone must be deleted in the web application first."), isPresented: $deleting, titleVisibility: .visible) {
            Button(session.t("Delete account"), role: .destructive) { Task { if await session.act({ try await session.client.deleteAccount() }) { session.signedIn = false } } }
        }
    }

    private func read() async { await load.run(session) { try await session.client.notices() } }
}

/// Gives the paired Apple Watch its own session: it can read a summary and pause, nothing else.
final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()
    var ready: Bool { WCSession.default.activationState == .activated && WCSession.default.isPaired && WCSession.default.isWatchAppInstalled }

    override init() {
        super.init()
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }

    @MainActor
    func connect(_ session: Session) async throws {
        let token = try await session.client.watchToken(label: "Apple Watch")
        try WCSession.default.updateApplicationContext(["origin": session.client.origin, "token": token, "workspace": session.client.workspace ?? "", "locale": session.locale])
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}

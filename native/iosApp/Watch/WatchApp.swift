import Shared
import SwiftUI
import WatchConnectivity

@main
struct ProspectraWatch: App {
    @StateObject private var session = Session()
    @StateObject private var link = PhoneLink()
    var body: some Scene { WindowGroup { Glance().environmentObject(session).onAppear { link.start(session) } } }
}

/// Receives the narrow session the iPhone made for this watch.
final class PhoneLink: NSObject, ObservableObject, WCSessionDelegate {
    private weak var session: Session?

    @MainActor func start(_ session: Session) {
        self.session = session
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private func take(_ c: [String: Any]) {
        guard let origin = c["origin"] as? String, let token = c["token"] as? String, let workspace = c["workspace"] as? String else { return }
        Task { @MainActor in
            guard let session, session.client.adopt(address: origin, token: token, workspaceId: workspace) else { return }
            if let locale = c["locale"] as? String { session.locale = locale }
            session.workspace = workspace
            session.signedIn = true
        }
    }

    func session(_ s: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) { take(s.receivedApplicationContext) }
    func session(_ s: WCSession, didReceiveApplicationContext context: [String: Any]) { take(context) }
}

/// Today at a glance, and a pause the server has to confirm. Never approve or send.
struct Glance: View {
    @EnvironmentObject private var session: Session
    @Environment(\.scenePhase) private var phase
    @StateObject private var load = Load<WatchSummary>()
    @State private var asking = false
    @State private var busy = false
    @State private var note: String?

    var body: some View {
        List {
            if !session.signedIn { Text(session.t("Open Prospectra on your phone, then choose Watch under You.")) }
            else if let d = load.data {
                if d.paused { Text(session.t("Everything is stopped. Agents and messages wait.")).foregroundStyle(.red) }
                if let at = load.savedAt { Text(session.t("You are offline. This is what you saw on {when}.", ["when": session.moment(at)])).font(.footnote) }
                Text(session.count(d.toReview, "{n} draft to review", "{n} drafts to review"))
                Text(session.count(d.replies, "{n} reply to answer", "{n} replies to answer"))
                if let m = d.meeting { VStack(alignment: .leading) { Text(m.title); Text(session.moment(m.startsAt)).font(.footnote).foregroundStyle(.secondary) } } else { Text(session.t("No meeting planned.")) }
                if d.canPause && !d.paused { Button(session.t(busy ? "Asking the server" : "Stop everything"), role: .destructive) { asking = true }.disabled(busy) }
            } else if let e = load.error { Text(session.t(e.message ?? "")); Button(session.t("Try again")) { Task { await read() } } }
            else { ProgressView() }
            if let note { Text(note) }
        }
        .navigationTitle("Prospectra")
        .task(id: "\(session.signedIn)\(phase)") { if session.signedIn, phase == .active { await read() } }
        .confirmationDialog(session.t("Only the phone or the web can start work again."), isPresented: $asking, titleVisibility: .visible) {
            Button(session.t("Stop everything"), role: .destructive) { Task { await stop() } }
        }
    }

    private func read() async { await load.run(session) { try await session.client.watchSummary() } }

    private func stop() async {
        busy = true
        // "Stopped" appears only after the server said so.
        do { try await session.client.watchPause(); await read(); note = session.t("The server confirmed the stop.") } catch {
            let e = Session.problem(error)
            note = session.t(e?.offline == false ? e?.message ?? "" : "Not stopped: the watch is offline. Use your phone.")
        }
        busy = false
    }
}

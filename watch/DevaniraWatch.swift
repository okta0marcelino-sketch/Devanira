import SwiftUI
import WatchConnectivity
import UserNotifications

// Add to a watchOS 10+ companion target. Only the paired phone can submit.
final class WatchLink: NSObject, ObservableObject, WCSessionDelegate {
    @Published var status = "Open Devanira on iPhone"
    @Published var ready = false
    @Published var task: String?
    override init() {
        super.init()
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        sessionReachabilityDidChange(session)
    }

    func sessionReachabilityDidChange(_ session: WCSession) {
        let reachable = session.isReachable
        DispatchQueue.main.async { self.ready = reachable }
    }

    func session(_ session: WCSession, didReceiveApplicationContext data: [String: Any]) {
        guard let id = data["task"] as? String, UUID(uuidString: id) != nil,
              let state = data["state"] as? String,
              ["queued","planning","running","validating","completed","blocked","paused","cancelled","failed"].contains(state) else { return }
        DispatchQueue.main.async {
            self.task = id
            self.status = state
        }
        if state == "completed" || state == "blocked" {
            let content = UNMutableNotificationContent()
            content.title = "Devanira"
            content.body = "A task has an update."
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
        }
    }

    func capture(_ value: String) {
        guard ready, !value.isEmpty, value.count <= 250 else { return }
        status = "Sending to iPhone"
        WCSession.default.sendMessage(["capture": value, "id": UUID().uuidString],
            replyHandler: { reply in
                let ok = reply["saved"] as? Bool == true
                DispatchQueue.main.async { self.status = ok ? "Saved on iPhone" : "Open iPhone to retry" }
            }, errorHandler: { _ in
                DispatchQueue.main.async { self.status = "Open iPhone to retry" }
            })
    }
}

@main struct DevaniraWatch: App {
    @StateObject private var link = WatchLink()
    @State private var draft = ""
    @AppStorage("theme") private var theme = "system"
    @Environment(\.colorScheme) var scheme
    var body: some Scene {
        WindowGroup {
            ScrollView {
                Text("Devanira").font(.headline)
                Text(link.status).accessibilityLabel("Task status, \(link.status)")
                TextField("Quick capture", text: $draft)
                Button("Send draft to iPhone") { link.capture(draft) }
                    .disabled(!link.ready || draft.isEmpty || draft.count > 250)
                    .tint(scheme == .dark ? Dark.primary : Light.primary)
                Button("Enable updates") {
                    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
                }
                Picker("Appearance", selection: $theme) {
                    Text("System").tag("system")
                    Text("Light").tag("light")
                    Text("Dark").tag("dark")
                }
            }.userActivity("com.letsngoffice.devanira.task") { activity in
                if let id = link.task { activity.userInfo = ["task":id] }
            }.preferredColorScheme(theme == "system" ? nil : theme == "dark" ? .dark : .light)
        }
    }
}

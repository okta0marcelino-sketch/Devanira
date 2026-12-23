import Foundation
import Security
import Shared
import SwiftUI

/// The session, in the Keychain and only on this device.
final class Vault: NSObject, Store {
    private func query(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "prospectra", kSecAttrAccount as String: key]
    }

    func get(key: String) -> String? {
        var q = query(key)
        q[kSecReturnData as String] = true
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    func set(key: String, value: String?) {
        SecItemDelete(query(key) as CFDictionary)
        guard let value else { return }
        var q = query(key)
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }

    func clear() {
        SecItemDelete([kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "prospectra"] as CFDictionary)
    }
}

/// Earlier answers for offline reading. The system may remove them at any time.
final class Files: NSObject, Store {
    private let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("answers")

    private func file(_ key: String) -> URL {
        folder.appendingPathComponent(Data(key.utf8).base64EncodedString().replacingOccurrences(of: "/", with: "_").suffix(200).description)
    }

    func get(key: String) -> String? { try? String(contentsOf: file(key), encoding: .utf8) }

    func set(key: String, value: String?) {
        guard let value else { try? FileManager.default.removeItem(at: file(key)); return }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? Data(value.utf8).write(to: file(key), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    func clear() { try? FileManager.default.removeItem(at: folder) }
}

@MainActor
final class Session: ObservableObject {
    let client: Client
    @Published var signedIn: Bool
    @Published var workspace: String?
    @Published var said: String?
    @AppStorage("locale") var locale = Locale.current.language.languageCode?.identifier == "id" ? "id" : "en"

    init() {
        let origin = Bundle.main.object(forInfoDictionaryKey: "ProspectraOrigin") as? String ?? "https://prospectra.example.com"
        client = AppleKt.appleClient(vault: Vault(), cache: Files(), origin: origin)
        signedIn = client.signedIn
        workspace = client.workspace
    }

    func t(_ text: String, _ values: [String: Any] = [:]) -> String {
        // English is the key, exactly as on the web and on Android.
        values.reduce(Words(locale: locale).say(text: text)) { $0.replacingOccurrences(of: "{\($1.key)}", with: "\($1.value)") }
    }

    func count(_ n: Int32, _ one: String, _ many: String) -> String { t(n == 1 ? one : many, ["n": n]) }

    func moment(_ iso: String) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        guard let date = f.date(from: iso) ?? plain.date(from: iso) else { return iso }
        return date.formatted(.dateTime.day().month().year().hour().minute().locale(Locale(identifier: locale == "id" ? "id_ID" : "en_GB")))
    }

    static func problem(_ error: Error) -> ApiError? { (error as NSError).userInfo["KotlinException"] as? ApiError }

    /// Runs a change and says what came of it. Returns whether it worked.
    @discardableResult
    func act(_ done: String? = nil, _ work: () async throws -> Void) async -> Bool {
        let before = signedIn
        do {
            try await work()
            if let done { said = t(done) }
            return true
        } catch {
            let e = Self.problem(error)
            if e?.signedOut == true, before { signedIn = false } else { said = t(e?.message ?? "The service is not reachable right now. Please try again.") }
            return false
        }
    }
}

/// One answer of the server with every state a screen has to show.
@MainActor
final class Load<T: AnyObject>: ObservableObject {
    @Published var data: T?
    @Published var savedAt: String?
    @Published var error: ApiError?

    func run(_ session: Session, _ fetch: () async throws -> Loaded<T>) async {
        do {
            let r = try await fetch()
            data = r.data
            savedAt = r.savedAt?.description()
            error = nil
        } catch {
            self.error = Session.problem(error)
            if self.error?.signedOut == true { session.signedIn = false }
        }
    }
}

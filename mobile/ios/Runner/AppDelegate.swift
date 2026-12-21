import Flutter
import UIKit
import UserNotifications
import firebase_messaging

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // UIScene apps must set the notification delegate before launch finishes.
    FLTFirebaseMessagingPlugin.configureNotificationCenterDelegate()
    // Categories match apns.payload.aps.category from the server. Apple Watch
    // mirrors these from the paired iPhone with an Open action.
    let open = UNNotificationAction(
      identifier: "OPEN", title: NSLocalizedString("Open", comment: ""), options: [.foreground])
    UNUserNotificationCenter.current().setNotificationCategories([
      UNNotificationCategory(identifier: "BRIEF", actions: [open], intentIdentifiers: []),
      UNNotificationCategory(identifier: "RECAP", actions: [open], intentIdentifiers: []),
    ])
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
  }
}

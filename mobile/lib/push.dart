import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'client.dart';

/// Firebase settings come from build flags, so no google-services.json or
/// GoogleService-Info.plist is committed. Without them push stays off.
///
/// flutter build apk --dart-define=FIREBASE_API_KEY=... \
///   --dart-define=FIREBASE_PROJECT_ID=... --dart-define=FIREBASE_SENDER_ID=... \
///   --dart-define=FIREBASE_ANDROID_APP_ID=... --dart-define=FIREBASE_IOS_APP_ID=...
class PushConfig {
  static const apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
  static const senderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const androidAppId = String.fromEnvironment('FIREBASE_ANDROID_APP_ID');
  static const iosAppId = String.fromEnvironment('FIREBASE_IOS_APP_ID');

  static String get appId => Platform.isIOS ? iosAppId : androidAppId;
  static bool get configured =>
      apiKey.isNotEmpty &&
      projectId.isNotEmpty &&
      senderId.isNotEmpty &&
      appId.isNotEmpty &&
      (Platform.isAndroid || Platform.isIOS);

  static FirebaseOptions get options => FirebaseOptions(
    apiKey: apiKey,
    appId: appId,
    messagingSenderId: senderId,
    projectId: projectId,
    iosBundleId: 'com.letsngoffice.devanira',
  );
}

/// The platform label the server stores. iPads report the same OS as iPhones,
/// so the shortest screen side separates them.
String pushPlatform({required bool ios, required double shortestSide}) =>
    !ios ? 'android' : (shortestSide >= 600 ? 'ipados' : 'ios');

final _token = RegExp(r'^[\w:-]{32,4096}$');

/// The exact body for POST /api/v1/devices. Throws on a malformed token.
Map<String, dynamic> registration(String token, String platform, String label) {
  if (!_token.hasMatch(token)) throw const FormatException('token');
  if (!['android', 'ios', 'ipados'].contains(platform))
    throw const FormatException('platform');
  final name = label.trim().isEmpty ? 'Device' : label.trim();
  return {
    'kind': 'fcm',
    'token': token,
    'platform': platform,
    'label': name.length > 60 ? name.substring(0, 60) : name,
  };
}

final _uuid = RegExp(r'^[a-f0-9-]{36}$');

/// The task to open from a notification's data, or null.
String? taskFromData(Map<String, dynamic> data) {
  final task = data['task'];
  return task is String && _uuid.hasMatch(task) ? task : null;
}

/// Thin wrapper over Firebase Messaging. Created only when [PushConfig.configured].
class NativePush {
  NativePush(this.onOpen, this.onForeground);
  final void Function(String task) onOpen;
  final void Function(RemoteMessage message) onForeground;
  final _subs = <StreamSubscription>[];

  static Future<bool> initialize() async {
    if (!PushConfig.configured) return false;
    try {
      await Firebase.initializeApp(options: PushConfig.options);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> listen() async {
    final m = FirebaseMessaging.instance;
    // iOS shows banners while the app is open; Android shows a SnackBar instead.
    await m.setForegroundNotificationPresentationOptions(
      alert: true,
      badge: false,
      sound: true,
    );
    final first = await m.getInitialMessage();
    final initial = first == null ? null : taskFromData(first.data);
    if (initial != null) onOpen(initial);
    _subs.add(
      FirebaseMessaging.onMessageOpenedApp.listen((msg) {
        final task = taskFromData(msg.data);
        if (task != null) onOpen(task);
      }),
    );
    _subs.add(FirebaseMessaging.onMessage.listen(onForeground));
  }

  /// Asks for permission, then registers this device with the workspace.
  /// Returns false when the person declined.
  Future<bool> enable(
    WorkspaceClient client,
    String platform,
    String label,
  ) async {
    final m = FirebaseMessaging.instance;
    final settings = await m.requestPermission(alert: true, sound: true);
    if (settings.authorizationStatus == AuthorizationStatus.denied ||
        settings.authorizationStatus == AuthorizationStatus.notDetermined)
      return false;
    if (Platform.isIOS) {
      // FCM needs the APNs token first; it can arrive a moment later.
      for (var i = 0; i < 10 && await m.getAPNSToken() == null; i++)
        await Future.delayed(const Duration(milliseconds: 500));
    }
    // The server sends with the FCM HTTP v1 `token` target. register() and
    // onRegistered return an installation ID instead; switch once the server
    // path for that ID is verified.
    // ignore: deprecated_member_use
    final token = await m.getToken();
    if (token == null) throw const FormatException('token');
    await client.call('/api/v1/devices', registration(token, platform, label));
    _subs.add(
      // ignore: deprecated_member_use
      m.onTokenRefresh.listen(
        (fresh) => unawaited(
          client
              .call('/api/v1/devices', registration(fresh, platform, label))
              .catchError((_) => null),
        ),
      ),
    );
    return true;
  }

  void dispose() {
    for (final s in _subs) s.cancel();
  }
}

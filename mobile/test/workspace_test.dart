import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:devanira/client.dart';
import 'package:devanira/main.dart';
import 'package:devanira/push.dart';

void main() {
  testWidgets('office staff can be chosen on a phone', (tester) async {
    await tester.pumpWidget(const Devanira(initial: {'language': 'id'}));
    await tester.pumpAndSettle();
    final menu = find.byType(DropdownButtonFormField<String>);
    await tester.ensureVisible(menu);
    await tester.pumpAndSettle();
    await tester.tap(menu);
    await tester.pumpAndSettle();
    for (final name in ['IT Support', 'Customer Service', 'QA Tester'])
      expect(find.text(name), findsWidgets);
    await tester.tap(find.text('Marketing').last);
    await tester.pumpAndSettle();
    expect(find.text('Marketing'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  test('results read cleanly without sharing', () {
    expect(
      readable(
        '# Checklist\n\n- [ ] Pesan tempat\n- [x] **Undang** tamu\n- Catatan \\*penting\\*',
      ),
      'CHECKLIST\n\n☐ Pesan tempat\n☑ Undang tamu\n• Catatan *penting*',
    );
    expect(
      readable('\uFEFF"Barang","Jumlah"\r\n"Buku","12"'),
      'Barang  |  Jumlah\nBuku  |  12',
    );
  });
  test('native push registration matches the server contract', () {
    final token = 'fcm:${'x' * 150}';
    expect(registration(token, 'ipados', '  iPad  '), {
      'kind': 'fcm',
      'token': token,
      'platform': 'ipados',
      'label': 'iPad',
    });
    expect(registration(token, 'android', 'x' * 80)['label'], 'x' * 60);
    expect(registration(token, 'ios', ' ')['label'], 'Device');
    expect(() => registration('bad token!', 'ios', 'a'), throwsFormatException);
    expect(() => registration(token, 'watchos', 'a'), throwsFormatException);
    expect(pushPlatform(ios: false, shortestSide: 800), 'android');
    expect(pushPlatform(ios: true, shortestSide: 390), 'ios');
    expect(pushPlatform(ios: true, shortestSide: 820), 'ipados');
    expect(
      taskFromData({'task': '0b6b3c62-3c1a-4c1e-9d6e-4c3f1a2b3c4d'}),
      '0b6b3c62-3c1a-4c1e-9d6e-4c3f1a2b3c4d',
    );
    expect(taskFromData({'task': '../settings'}), isNull);
    expect(taskFromData({}), isNull);
    // Without build-time Firebase settings, push stays off.
    expect(PushConfig.configured, isFalse);
  });
  testWidgets('recap card and notification settings are reachable', (
    tester,
  ) async {
    await tester.pumpWidget(const Devanira(initial: {'language': 'id'}));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Mingguku, siap dibagikan'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Mingguku, siap dibagikan'), findsOneWidget);
    await tester.tap(find.text('Pengaturan').last);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text(
        'Build ini belum berisi pengaturan Firebase, jadi notifikasi mati.',
      ),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(
      find.text(
        'Build ini belum berisi pengaturan Firebase, jadi notifikasi mati.',
      ),
      findsOneWidget,
    );
  });
  test('a refusal carries its status and reason', () {
    const e = Refused(401, 'Code required');
    expect(e.status, 401);
    expect(e.reason, 'Code required');
    // An address that is not HTTPS never receives the key.
    expect(
      WorkspaceClient.signIn('http://localhost', 'key', ''),
      throwsFormatException,
    );
  });
  test('only an explicit HTTPS origin is accepted', () {
    expect(WorkspaceClient.allowed('http://localhost'), isFalse);
    expect(WorkspaceClient.allowed('https://a@b.com'), isFalse);
    expect(WorkspaceClient.allowed('https://example.com/x'), isFalse);
    expect(WorkspaceClient.allowed('https://example.com'), isTrue);
    expect(requestId(), isNot(equals(requestId())));
  });
  testWidgets('draft survives width and posture changes', (tester) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    for (final width in [320, 390, 768, 1024, 1440, 390]) {
      tester.view.physicalSize = Size(width.toDouble(), 850);
      await tester.pumpWidget(
        const Devanira(initial: {'draft': 'checklist: tea, book'}),
      );
      await tester.pumpAndSettle();
      expect(find.text('checklist: tea, book'), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('changing the workspace clears a typed credential', (
    tester,
  ) async {
    await tester.pumpWidget(const Devanira(initial: {'language': 'en'}));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Settings').last);
    await tester.pumpAndSettle();
    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'https://first.example');
    await tester.enterText(fields.at(1), 'synthetic');
    await tester.enterText(fields.at(0), 'https://second.example');
    expect(tester.widget<TextField>(fields.at(1)).controller!.text, isEmpty);
  });

  testWidgets('simulated book and tabletop hinges keep controls clear', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(840, 900);
    addTearDown(tester.view.reset);
    for (final rect in [
      const Rect.fromLTWH(410, 0, 20, 900),
      const Rect.fromLTWH(0, 440, 840, 20),
    ]) {
      tester.view.displayFeatures = [
        ui.DisplayFeature(
          bounds: rect,
          type: ui.DisplayFeatureType.hinge,
          state: ui.DisplayFeatureState.postureHalfOpened,
        ),
      ];
      await tester.pumpWidget(
        const Devanira(
          initial: {'draft': 'checklist: phone, book', 'language': 'en'},
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('checklist: phone, book'), findsOneWidget);
      expect(
        tester.getRect(find.byType(NavigationBar)).overlaps(rect),
        isFalse,
      );
      expect(tester.getRect(find.text('Devanira')).overlaps(rect), isFalse);
      expect(tester.takeException(), isNull);
    }
  });
}

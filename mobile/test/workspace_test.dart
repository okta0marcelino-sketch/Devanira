import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:devanira/client.dart';
import 'package:devanira/main.dart';

void main() {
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

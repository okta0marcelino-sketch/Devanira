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
}

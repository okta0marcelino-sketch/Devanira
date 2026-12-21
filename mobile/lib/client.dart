import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'routes.dart';

String requestId() {
  final random = Random.secure();
  final bytes = List.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  final s = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return [
    s.substring(0, 8),
    s.substring(8, 12),
    s.substring(12, 16),
    s.substring(16, 20),
    s.substring(20),
  ].join('-');
}

class WorkspaceClient {
  WorkspaceClient(this.origin, this.key);
  final String origin, key;
  static bool allowed(String address) {
    final u = Uri.tryParse(address);
    return u != null &&
        u.scheme == 'https' &&
        u.host.isNotEmpty &&
        u.userInfo.isEmpty &&
        !u.hasQuery &&
        !u.hasFragment &&
        u.path.isEmpty;
  }

  Future<Uint8List> bytes(String path, [Map<String, dynamic>? body]) async {
    if (!allowed(origin) || key.isEmpty) throw const FormatException();
    final http = HttpClient()..connectionTimeout = const Duration(seconds: 8);
    try {
      final req = await http.openUrl(
        body == null ? 'GET' : 'POST',
        Uri.parse(origin + path),
      );
      req.followRedirects = false;
      req.headers.set('Authorization', 'Bearer $key');
      req.headers.contentType = ContentType.json;
      if (body != null) req.add(utf8.encode(jsonEncode(body)));
      final r = await req.close().timeout(const Duration(seconds: 20));
      if (r.statusCode < 200 || r.statusCode >= 300)
        throw const HttpException('Workspace unavailable');
      final data = BytesBuilder();
      await for (final chunk in r.timeout(const Duration(seconds: 15))) {
        if (data.length + chunk.length > 16000000)
          throw const FormatException();
        data.add(chunk);
      }
      return data.takeBytes();
    } finally {
      http.close(force: true);
    }
  }

  Future<dynamic> call(String path, [Map<String, dynamic>? body]) async =>
      jsonDecode(utf8.decode(await bytes(path, body)));
  Future<List> tasks() async => await call(Routes.tasks) as List;
}

/// Markdown and CSV made easy to read as plain text on a phone.
String readable(String text) {
  final lines = text
      .replaceAll('\r', '')
      .replaceFirst('\uFEFF', '')
      .split('\n');
  return lines
      .map((l) {
        final check = RegExp(r'^\s*[-*]\s+\[( |x|X)\]\s+').firstMatch(l);
        if (check != null)
          return (check.group(1) == ' ' ? '☐ ' : '☑ ') + l.substring(check.end);
        final heading = RegExp(r'^#{1,4}\s+').firstMatch(l);
        if (heading != null) return l.substring(heading.end).toUpperCase();
        final bullet = RegExp(r'^\s*[-*]\s+').firstMatch(l);
        if (bullet != null) return '• ' + l.substring(bullet.end);
        return l;
      })
      .join('\n')
      .replaceAll('**', '')
      .replaceAllMapped(RegExp(r'\\([\\`*_\[\]<>#|])'), (m) => m[1]!)
      .replaceAllMapped(
        RegExp(r'"([^"\n]*)"(,|$)', multiLine: true),
        (m) => '${m[1]}${m[2] == ',' ? '  |  ' : ''}',
      )
      .trim();
}

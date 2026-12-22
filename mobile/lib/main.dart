import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:share_plus/share_plus.dart';

import 'client.dart';
import 'push.dart';
import 'routes.dart';
import 'tokens.dart';

const storage = FlutterSecureStorage();
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final pushReady = await NativePush.initialize();
  try {
    final data = await storage.readAll();
    // Load the origin and bearer token together. A partial write cannot pair a
    // previous credential with a different workspace.
    final pair = jsonDecode(data['connection'] ?? '{}') as Map;
    runApp(
      Devanira(
        pushReady: pushReady,
        initial: {
          ...data,
          'origin': pair['origin'] ?? '',
          'token': pair['token'] ?? '',
        },
      ),
    );
  } catch (_) {
    runApp(
      const MaterialApp(
        home: Scaffold(
          body: SafeArea(
            child: Center(
              child: Text(
                'Secure storage unavailable. Unlock your device and reopen Devanira.',
              ),
            ),
          ),
        ),
      ),
    );
  }
}

ThemeData theme(Map<String, Color> p, Brightness b) {
  final scheme = ColorScheme.fromSeed(seedColor: p['primary']!, brightness: b)
      .copyWith(
        primary: p['primary'],
        onPrimary: p['onPrimary'],
        surface: p['surface'],
        onSurface: p['text'],
        outline: p['border'],
        secondary: p['maroon'],
        onSurfaceVariant: p['muted'],
        error: p['error'],
      );
  return ThemeData(
    colorScheme: scheme,
    scaffoldBackgroundColor: p['canvas'],
    useMaterial3: true,
    appBarTheme: AppBarTheme(
      backgroundColor: p['canvas'],
      foregroundColor: p['primary'],
      centerTitle: true,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: p['surface'],
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
    ),
  );
}

class Devanira extends StatefulWidget {
  const Devanira({super.key, required this.initial, this.pushReady = false});
  final Map<String, String> initial;
  final bool pushReady;
  @override
  State<Devanira> createState() => _DevaniraState();
}

class _DevaniraState extends State<Devanira> with WidgetsBindingObserver {
  late final draft = TextEditingController(text: widget.initial['draft']);
  late final origin = TextEditingController(text: widget.initial['origin']);
  late final keyField = TextEditingController(text: widget.initial['token']);
  late String preference = widget.initial['theme'] ?? 'system';
  late String language =
      widget.initial['language'] ??
      (WidgetsBinding.instance.platformDispatcher.locale.languageCode == 'id'
          ? 'id'
          : 'en');
  late String pending = widget.initial['pending'] ?? '';
  late String mode = widget.initial['mode'] ?? 'auto';
  // Empty means Devanira itself; otherwise an office staff role.
  String staff = '';
  late bool connected = widget.initial['token']?.isNotEmpty == true;
  String message = '';
  List rows = [];
  Map? selected;
  int index = 0;
  bool busy = false;
  Timer? poll;
  Future<void> writes = Future.value();
  NativePush? push;
  late bool pushOn = widget.initial['push'] == 'on';
  final messenger = GlobalKey<ScaffoldMessengerState>();
  final previews = <String, Future<Uint8List>>{};
  String t(String en, String id) => language == 'id' ? id : en;
  WorkspaceClient get client =>
      WorkspaceClient(origin.text.trim(), keyField.text.trim());
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    draft.addListener(() {
      pending = '';
      persist('draft', draft.text);
      persist('pending', '');
    });
    if (widget.initial['token']?.isNotEmpty == true) unawaited(refresh());
    if (widget.pushReady) {
      push = NativePush(openTask, (message) {
        unawaited(refresh());
        final task = taskFromData(message.data);
        messenger.currentState?.showSnackBar(
          SnackBar(
            content: Text(message.notification?.title ?? 'Devanira'),
            action: task == null
                ? null
                : SnackBarAction(
                    label: t('Open', 'Buka'),
                    onPressed: () => openTask(task),
                  ),
          ),
        );
      });
      unawaited(push!.listen().catchError((_) {}));
    }
    poll = Timer.periodic(const Duration(seconds: 6), (_) {
      if (index == 1 && !busy && mounted && connected) unawaited(refresh());
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !busy && connected)
      unawaited(refresh());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    push?.dispose();
    poll?.cancel();
    draft.dispose();
    origin.dispose();
    keyField.dispose();
    super.dispose();
  }

  void persist(String key, String value) {
    writes = writes
        .then((_) => storage.write(key: key, value: value))
        .catchError((Object e) {
          if (mounted)
            setState(
              () => message = t(
                'Could not save on device',
                'Gagal menyimpan di perangkat',
              ),
            );
        });
  }

  void invalidateConnection({bool clearKey = false}) {
    if (clearKey) keyField.clear();
    if (!connected) return;
    setState(() {
      connected = false;
      rows = [];
      selected = null;
      pending = '';
    });
    persist('pending', '');
    persist('connection', '{}');
  }

  Future<void> protect(
    Future<void> Function() fn, {
    bool connecting = false,
  }) async {
    if (busy) return;
    if ((!connecting && !connected) ||
        !WorkspaceClient.allowed(origin.text.trim()) ||
        keyField.text.trim().isEmpty) {
      setState(() {
        index = 2;
        message = t(
          'Enter your HTTPS workspace and key.',
          'Masukkan alamat HTTPS dan kunci.',
        );
      });
      return;
    }
    setState(() {
      busy = true;
      message = '';
    });
    try {
      await fn();
    } catch (_) {
      if (mounted)
        setState(
          () => message = t(
            'Check the server, connection and key. Your draft is unchanged.',
            'Periksa server, koneksi, dan kunci. Draf tidak diubah.',
          ),
        );
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> sync() async {
    final c = client;
    final updated = await c.tasks();
    final id = selected?['id'];
    final detail = id == null ? null : await c.call('${Routes.tasks}/$id');
    if (mounted &&
        origin.text.trim() == c.origin &&
        keyField.text.trim() == c.key)
      setState(() {
        rows = updated;
        if (selected?['id'] == id) selected = detail;
      });
  }

  Future<void> refresh() => protect(sync);

  /// Opens a task from a notification tap.
  void openTask(String id) {
    if (!connected) return;
    setState(() => index = 1);
    unawaited(
      protect(() async {
        final data = await client.call('${Routes.tasks}/$id');
        if (mounted) setState(() => selected = data);
      }),
    );
  }

  Future<void> enablePush(BuildContext context) async {
    final shortest = MediaQuery.sizeOf(context).shortestSide;
    await protect(() async {
      final platform = pushPlatform(
        ios: Platform.isIOS,
        shortestSide: shortest,
      );
      final label = {
        'android': shortest >= 600 ? 'Android tablet' : 'Android phone',
        'ios': 'iPhone',
        'ipados': 'iPad',
      }[platform]!;
      final ok = await push!.enable(client, platform, label);
      if (!mounted) return;
      setState(() {
        pushOn = ok;
        message = ok
            ? t(
                'Notifications are on. Paired watches show them too.',
                'Notifikasi aktif. Jam tangan yang terhubung juga menampilkannya.',
              )
            : t(
                'Notifications are blocked. Allow them in system settings.',
                'Notifikasi diblokir. Izinkan di pengaturan sistem.',
              );
      });
      persist('push', ok ? 'on' : '');
    });
  }

  /// Hands a finished result to the Marketing staff for soft-selling copy.
  Future<void> promote(String source) => protect(() async {
    final created = await client.call(Routes.tasks, {
      'requestId': requestId(),
      'prompt': t(
        'Create soft-selling promotion material from this result.',
        'Buat materi promosi soft selling dari hasil ini.',
      ),
      'role': 'marketing',
      'source': source,
    });
    if (!mounted) return;
    setState(() => selected = created);
    await sync();
  });

  /// Starts a shareable weekly recap card.
  Future<void> recap() => protect(() async {
    final created = await client.call(Routes.tasks, {
      'requestId': requestId(),
      'prompt': t('Weekly recap', 'Rekap mingguan'),
      'kind': 'recap',
    });
    if (!mounted) return;
    setState(() {
      index = 1;
      selected = created;
    });
    await sync();
  });
  Future<void> submit() => protect(() async {
    if (draft.text.trim().isEmpty) return;
    if (pending.isEmpty) pending = requestId();
    persist('pending', pending);
    await writes;
    final created = await client.call(Routes.tasks, {
      'requestId': pending,
      'prompt': draft.text,
      'mode': staff.isEmpty ? mode : 'auto',
      if (staff.isNotEmpty) 'role': staff,
    });
    if (!mounted) return;
    draft.clear();
    setState(() {
      index = 1;
      selected = created;
    });
    await sync();
  });
  Widget home(BuildContext context) {
    return ListView(
      key: const PageStorageKey('compose'),
      padding: const EdgeInsets.all(20),
      children: [
        Image.asset('assets/fox.png', height: 132, excludeFromSemantics: true),
        Text(
          t('What can I help you with?', 'Apa yang bisa saya bantu?'),
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 22),
        TextField(
          controller: draft,
          enabled: !busy,
          minLines: 4,
          maxLines: 10,
          maxLength: 8000,
          decoration: InputDecoration(
            labelText: t('Describe a task', 'Tulis tugas'),
          ),
        ),
        DropdownButtonFormField<String>(
          initialValue: staff,
          isExpanded: true,
          decoration: InputDecoration(labelText: t('Send to', 'Kirim ke')),
          items: [
            DropdownMenuItem(
              value: '',
              child: Text(t('General assistant', 'Asisten umum')),
            ),
            const DropdownMenuItem(value: 'it', child: Text('IT Support')),
            const DropdownMenuItem(
              value: 'cs',
              child: Text('Customer Service'),
            ),
            const DropdownMenuItem(
              value: 'marketing',
              child: Text('Marketing'),
            ),
            const DropdownMenuItem(value: 'qa', child: Text('QA Tester')),
          ],
          onChanged: busy
              ? null
              : (v) => setState(() {
                  staff = v!;
                  pending = '';
                  persist('pending', '');
                }),
        ),
        const SizedBox(height: 12),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 12,
          children: [
            DropdownButton<String>(
              value: mode,
              onChanged: busy
                  ? null
                  : (v) => setState(() {
                      mode = v!;
                      pending = '';
                      persist('pending', '');
                      persist('mode', mode);
                    }),
              items: [
                'auto',
                'economy',
                'expert',
              ].map((k) => DropdownMenuItem(value: k, child: Text(k))).toList(),
            ),
            FilledButton.icon(
              onPressed: busy ? null : submit,
              icon: const Icon(Icons.arrow_upward),
              label: Text(t('Start task', 'Mulai tugas')),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Card(
          elevation: 0,
          color: Theme.of(context).colorScheme.secondaryContainer,
          child: ListTile(
            leading: const Icon(Icons.auto_awesome),
            title: Text(
              t('My week, ready to share', 'Mingguku, siap dibagikan'),
            ),
            subtitle: Text(
              t(
                'Story card with your streak, fox rank and privacy receipt.',
                'Kartu story berisi streak, level rubah, dan struk privasi.',
              ),
            ),
            trailing: const Icon(Icons.ios_share),
            onTap: busy ? null : recap,
          ),
        ),
        const Divider(height: 36),
        for (final p in [
          t(
            'Checklist: Confirm venue, Invite speakers, Print name tags',
            'Daftar tugas: Pesan tempat, Undang pembicara, Cetak kartu nama',
          ),
          t(
            'Poster: The Sunday Market | 8 AM · Riverside Park',
            'Poster: Pasar Minggu | 08.00 · Taman Kota',
          ),
        ])
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(p),
            trailing: const Icon(Icons.north_east),
            onTap: busy ? null : () => draft.text = p,
          ),
      ],
    );
  }

  Future<void> download(Map f, BuildContext button) async {
    final box = button.findRenderObject()! as RenderBox;
    final rect = box.localToGlobal(Offset.zero) & box.size;
    await protect(() async {
      final data = await client.bytes('${Routes.artifacts}/${f["id"]}');
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile.fromData(data, mimeType: f['mime'])],
          fileNameOverrides: [f['name']],
          sharePositionOrigin: rect,
        ),
      );
    });
  }

  Widget taskPane() {
    final item = selected;
    if (item == null || item['state'] == null) {
      return RefreshIndicator(
        onRefresh: refresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            if (rows.isEmpty)
              ListTile(title: Text(t('No tasks yet', 'Belum ada tugas'))),
            for (final row in rows)
              ListTile(
                title: Text(
                  row['prompt'],
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: Text(row['state']),
                trailing: const Icon(Icons.chevron_right),
                onTap: busy
                    ? null
                    : () => protect(() async {
                        final data = await client.call(
                          '${Routes.tasks}/${row["id"]}',
                        );
                        if (mounted) setState(() => selected = data);
                      }),
              ),
          ],
        ),
      );
    }
    final state = item['state'];
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: BackButton(onPressed: () => setState(() => selected = null)),
        ),
        SelectableText(item['prompt']),
        const SizedBox(height: 12),
        Semantics(liveRegion: true, child: Text(state)),
        if (item['detail'] == 'gateway')
          Text(
            t(
              'Paid AI is disabled. Try a local example.',
              'AI berbayar dinonaktifkan. Coba contoh lokal.',
            ),
          ),
        for (final event in item['events'])
          ListTile(
            leading: const Icon(Icons.schedule),
            title: Text(event['state']),
          ),
        for (final f in item['files'])
          if (f['mime'] == 'image/png')
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 520),
                child: FutureBuilder<Uint8List>(
                  future: previews.putIfAbsent(
                    f['id'],
                    () => client.bytes('${Routes.artifacts}/${f["id"]}'),
                  ),
                  builder: (context, snap) => snap.hasData
                      ? Image.memory(
                          snap.data!,
                          semanticLabel: f['name'],
                          fit: BoxFit.contain,
                        )
                      : const SizedBox(
                          height: 120,
                          child: Center(child: CircularProgressIndicator()),
                        ),
                ),
              ),
            ),
        // Text results are readable right here, without sharing first.
        for (final f in item['files'])
          if (const [
            'text/markdown',
            'text/plain',
            'text/csv',
          ].contains(f['mime']))
            Card(
              margin: const EdgeInsets.symmetric(vertical: 8),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: FutureBuilder<Uint8List>(
                  future: previews.putIfAbsent(
                    f['id'],
                    () => client.bytes('${Routes.artifacts}/${f["id"]}'),
                  ),
                  builder: (context, snap) => snap.hasData
                      ? SelectableText(
                          readable(
                            utf8.decode(snap.data!, allowMalformed: true),
                          ),
                        )
                      : const LinearProgressIndicator(),
                ),
              ),
            ),
        if (state == 'completed' && item['role'] != 'marketing')
          OutlinedButton.icon(
            onPressed: busy ? null : () => promote(item['id']),
            icon: const Icon(Icons.campaign_outlined),
            label: Text(t('Promote', 'Promosikan')),
          ),
        for (final f in item['files'])
          Builder(
            builder: (button) => ListTile(
              title: Text(f['name']),
              trailing: const Icon(Icons.ios_share),
              onTap: busy ? null : () => download(f, button),
            ),
          ),
        for (final action
            in (state == 'paused'
                ? ['resume', 'cancel']
                : ['blocked', 'failed', 'cancelled'].contains(state)
                ? ['retry']
                : state == 'completed'
                ? <String>[]
                : ['pause', 'cancel']))
          OutlinedButton(
            onPressed: busy
                ? null
                : () => protect(() async {
                    await client.call(
                      '${Routes.tasks}/${item["id"]}/$action',
                      {},
                    );
                    await sync();
                  }),
            child: Text(action),
          ),
        TextButton(
          onPressed: busy
              ? null
              : () {
                  draft.text = item['prompt'];
                  setState(() => index = 0);
                },
          child: Text(t('Revise', 'Revisi')),
        ),
      ],
    );
  }

  Widget settings() => ListView(
    padding: const EdgeInsets.all(20),
    children: [
      TextField(
        enabled: !busy,
        controller: origin,
        onChanged: (_) => invalidateConnection(clearKey: true),
        autocorrect: false,
        keyboardType: TextInputType.url,
        decoration: InputDecoration(
          labelText: t('Workspace HTTPS origin', 'Alamat HTTPS'),
          hintText: 'https://letsngoffice.com',
        ),
      ),
      const SizedBox(height: 16),
      TextField(
        enabled: !busy,
        controller: keyField,
        onChanged: (_) => invalidateConnection(),
        autocorrect: false,
        enableSuggestions: false,
        obscureText: true,
        decoration: InputDecoration(
          labelText: t('Workspace key', 'Kunci ruang kerja'),
        ),
      ),
      const SizedBox(height: 16),
      FilledButton(
        onPressed: busy
            ? null
            : () => protect(() async {
                final list = await client.tasks();
                if (!mounted) return;
                persist(
                  'connection',
                  jsonEncode({
                    'origin': origin.text.trim(),
                    'token': keyField.text.trim(),
                  }),
                );
                connected = true;
                setState(() {
                  rows = list;
                  selected = null;
                  index = 1;
                });
              }, connecting: true),
        child: Text(t('Connect', 'Hubungkan')),
      ),
      const SizedBox(height: 24),
      Text(t('Appearance', 'Tampilan')),
      DropdownButton(
        value: preference,
        items: ThemeMode.values
            .map((v) => DropdownMenuItem(value: v.name, child: Text(v.name)))
            .toList(),
        onChanged: (v) {
          setState(() => preference = v!);
          persist('theme', preference);
        },
      ),
      DropdownButton(
        value: language,
        items: const [
          DropdownMenuItem(value: 'en', child: Text('English')),
          DropdownMenuItem(value: 'id', child: Text('Bahasa Indonesia')),
        ],
        onChanged: (v) {
          setState(() => language = v!);
          persist('language', language);
        },
      ),
      const SizedBox(height: 24),
      Text(
        t('Notifications', 'Notifikasi'),
        style: const TextStyle(fontWeight: FontWeight.w600),
      ),
      Text(
        t(
          'Get your daily brief and weekly recap on this phone or tablet. Messages show counts only, never task text. Paired Wear OS and Apple Watch devices mirror them.',
          'Terima ringkasan harian dan rekap mingguan di ponsel atau tablet ini. Pesan hanya berisi jumlah, tanpa teks tugas. Wear OS dan Apple Watch yang terhubung ikut menampilkannya.',
        ),
      ),
      const SizedBox(height: 8),
      Builder(
        builder: (context) => push == null
            ? Text(
                t(
                  'This build has no Firebase settings, so notifications are off.',
                  'Build ini belum berisi pengaturan Firebase, jadi notifikasi mati.',
                ),
              )
            : FilledButton.tonalIcon(
                onPressed: busy || !connected
                    ? null
                    : () => enablePush(context),
                icon: Icon(
                  pushOn
                      ? Icons.notifications_active
                      : Icons.notifications_none,
                ),
                label: Text(
                  pushOn
                      ? t(
                          'Notifications on · Re-register',
                          'Notifikasi aktif · Daftar ulang',
                        )
                      : t('Turn on notifications', 'Nyalakan notifikasi'),
                ),
              ),
      ),
      const SizedBox(height: 24),
      TextButton(
        onPressed: busy ? null : () => invalidateConnection(clearKey: true),
        child: Text(t('Disconnect', 'Putuskan koneksi')),
      ),
    ],
  );
  @override
  Widget build(BuildContext context) => MaterialApp(
    scaffoldMessengerKey: messenger,
    debugShowCheckedModeBanner: false,
    title: 'Devanira',
    theme: theme(light, Brightness.light),
    darkTheme: theme(dark, Brightness.dark),
    themeMode: ThemeMode.values.byName(preference),
    locale: Locale(language),
    supportedLocales: const [Locale('en'), Locale('id')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    home: Builder(
      builder: (context) {
        final width = MediaQuery.sizeOf(context).width;
        final fs = MediaQuery.displayFeaturesOf(context);
        final height = MediaQuery.sizeOf(context).height;
        final book = fs.any((f) => f.bounds.height >= height - 1);
        final tabletop = fs.any((f) => f.bounds.width >= width - 1);
        final dual = width >= 760 && index != 2 && !tabletop;
        final labels = [
          t('Home', 'Beranda'),
          t('Tasks', 'Tugas'),
          t('Settings', 'Pengaturan'),
        ];
        final icons = [
          Icons.home_outlined,
          Icons.checklist,
          Icons.settings_outlined,
        ];
        Widget pane(Widget child, Alignment side) => DisplayFeatureSubScreen(
          anchorPoint: side == Alignment.centerLeft
              ? Offset.zero
              : Offset(width, 0),
          child: SafeArea(child: child),
        );
        final primaryPane = Scaffold(
          appBar: AppBar(
            title: const Text('Devanira'),
            actions: [
              IconButton(
                onPressed: busy ? null : refresh,
                tooltip: t('Refresh', 'Muat ulang'),
                icon: const Icon(Icons.refresh),
              ),
            ],
          ),
          body: Column(
            children: [
              if (busy) const LinearProgressIndicator(),
              if (message.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.all(8),
                  child: Semantics(liveRegion: true, child: Text(message)),
                ),
              Expanded(
                child: dual && !book
                    ? Row(
                        children: [
                          Expanded(child: SafeArea(child: home(context))),
                          const VerticalDivider(),
                          Expanded(child: SafeArea(child: taskPane())),
                        ],
                      )
                    : SafeArea(
                        child: index == 0 || dual
                            ? home(context)
                            : index == 1
                            ? taskPane()
                            : settings(),
                      ),
              ),
            ],
          ),
          bottomNavigationBar: NavigationBar(
            selectedIndex: index,
            onDestinationSelected: (v) {
              setState(() => index = v);
              if (v == 1 && !busy) unawaited(refresh());
            },
            destinations: List.generate(
              3,
              (i) =>
                  NavigationDestination(icon: Icon(icons[i]), label: labels[i]),
            ),
          ),
        );
        // Keep the toolbar and bottom destinations off the hinge as well.
        if (!book && !tabletop) return primaryPane;
        if (!book || !dual) return pane(primaryPane, Alignment.centerLeft);
        return Stack(
          fit: StackFit.expand,
          children: [
            pane(primaryPane, Alignment.centerLeft),
            pane(
              Scaffold(
                appBar: AppBar(title: Text(labels[1])),
                body: taskPane(),
              ),
              Alignment.centerRight,
            ),
          ],
        );
      },
    ),
  );
}

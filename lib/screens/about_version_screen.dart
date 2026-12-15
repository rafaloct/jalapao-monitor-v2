import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../config/app_config.dart';
import '../theme/jalapao_theme.dart';

/// Uma funcionalidade do app segundo docs/funcionalidades.json.
class FeatureEntry {
  const FeatureEntry({
    required this.id,
    required this.nome,
    required this.onde,
  });
  final String id;
  final String nome;
  final String onde;
}

/// Funcionalidades ativas do app (superfície `app`), na ordem do inventário.
List<FeatureEntry> parseAppFeatures(String json) {
  final data = jsonDecode(json) as Map<String, dynamic>;
  final list = (data['funcionalidades'] as List).cast<Map<String, dynamic>>();
  return [
    for (final f in list)
      if (f['superficie'] == 'app' && f['status'] == 'ativa')
        FeatureEntry(
          id: f['id'] as String,
          nome: f['nome'] as String,
          onde: (f['onde'] as String?) ?? '',
        ),
  ];
}

/// "Sobre esta versão": o que este APK contém e de que commit veio, para o
/// operador e a coordenação conferirem no próprio tablet.
class AboutVersionScreen extends StatelessWidget {
  const AboutVersionScreen({super.key, this.bundle});

  /// Para testes; padrão é o rootBundle.
  final AssetBundle? bundle;

  @override
  Widget build(BuildContext context) {
    final b = bundle ?? rootBundle;
    final published = AppConfig.appVersion != 'dev';
    return Scaffold(
      appBar: AppBar(title: const Text('Sobre esta versão')),
      body: FutureBuilder<String>(
        future: b.loadString('docs/funcionalidades.json'),
        builder: (context, snap) {
          final features = snap.hasData
              ? parseAppFeatures(snap.data!)
              : const <FeatureEntry>[];
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text(
                'Versão ${AppConfig.appVersion}',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 4),
              Text(
                'Commit ${AppConfig.gitSha}'
                '${AppConfig.buildDate.isEmpty ? '' : ' · gerado em ${AppConfig.buildDate}'}',
                style: const TextStyle(color: JalapaoTheme.textMuted),
              ),
              if (!published) ...[
                const SizedBox(height: 8),
                const Text(
                  'Build local (não publicado). Os tablets de campo devem usar o APK da release.',
                  style: TextStyle(color: JalapaoTheme.textMuted),
                ),
              ],
              const SizedBox(height: 20),
              Text(
                'O que este app tem (${features.length})',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              if (snap.hasError)
                const Text(
                  'Lista de funcionalidades indisponível neste build.',
                ),
              for (final f in features)
                ListTile(
                  key: ValueKey('feature-${f.id}'),
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(
                    Icons.check_circle_outline,
                    color: JalapaoTheme.ok,
                  ),
                  title: Text(f.nome),
                  subtitle: f.onde.isEmpty ? null : Text(f.onde),
                ),
            ],
          );
        },
      ),
    );
  }
}

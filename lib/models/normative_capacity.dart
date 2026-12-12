import 'place.dart';

/// Turno/janela de entrada prevista em norma de visitação (ex.: IN Naturatins 02/2024).
class CapacityShift {
  const CapacityShift({
    required this.shift,
    this.quota,
    required this.entryWindow,
    this.maxExit,
  });

  final String shift;
  final int? quota;
  final String entryWindow;
  final String? maxExit;

  factory CapacityShift.fromJson(Map<String, dynamic> json) {
    return CapacityShift(
      shift: (json['shift'] ?? '').toString(),
      quota: (json['quota'] as num?)?.toInt(),
      entryWindow: (json['entry_window'] ?? '').toString(),
      maxExit: json['max_exit'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'shift': shift,
      'quota': quota,
      'entry_window': entryWindow,
      'max_exit': maxExit,
    };
  }
}

/// Registro versionado de limite operacional/normativo de visitação por atrativo.
///
/// Fonte canônica espelhada em:
/// - PocketBase collection `normative_capacities`
/// - `data/capacity/normative_capacities_v1.json`
/// - `hub/src/lib/normative-capacity.ts`
///
/// Invariante (docs/contracts/environmental-indicators.md):
/// limite operacional/normativo NÃO equivale a capacidade de suporte ambiental.
class NormativeCapacity {
  const NormativeCapacity({
    this.id = '',
    this.placeId,
    required this.placeSlug,
    this.aliases = const [],
    required this.placeName,
    required this.placeType,
    this.capacityInstantaneous,
    this.capacityDaily,
    this.capacityShifts = const [],
    this.maxPaxPerGuide,
    required this.sourceNorm,
    required this.capacityStatus,
    this.managingAuthority,
    required this.version,
    required this.effectiveFrom,
    this.effectiveUntil,
    required this.isActive,
    this.notes = '',
  });

  final String id;
  final String? placeId;
  final String placeSlug;
  final List<String> aliases;
  final String placeName;
  final String placeType;
  final int? capacityInstantaneous;
  final int? capacityDaily;
  final List<CapacityShift> capacityShifts;
  final int? maxPaxPerGuide;
  final String sourceNorm;
  final String capacityStatus;
  final String? managingAuthority;
  final int version;
  final DateTime effectiveFrom;
  final DateTime? effectiveUntil;
  final bool isActive;
  final String notes;

  static int? _positiveIntOrNull(dynamic raw) {
    if (raw == null) return null;
    final val = (raw as num).toInt();
    return val > 0 ? val : null;
  }

  static DateTime? _parseDateOrNull(dynamic raw) {
    if (raw == null) return null;
    final text = raw.toString().trim();
    if (text.isEmpty) return null;
    return DateTime.tryParse(text.replaceFirst(' ', 'T'));
  }

  factory NormativeCapacity.fromJson(Map<String, dynamic> json) {
    final rawAliases = json['aliases'];
    final aliases = rawAliases is List
        ? rawAliases.map((e) => e.toString()).toList()
        : const <String>[];

    final rawShifts = json['capacity_shifts'];
    final shifts = rawShifts is List
        ? rawShifts
              .whereType<Map>()
              .map((e) => CapacityShift.fromJson(Map<String, dynamic>.from(e)))
              .toList()
        : const <CapacityShift>[];

    final rawPlaceId = (json['place_id'] ?? '').toString().trim();

    return NormativeCapacity(
      id: (json['id'] ?? '').toString(),
      placeId: rawPlaceId.isEmpty ? null : rawPlaceId,
      placeSlug: (json['place_slug'] ?? '').toString(),
      aliases: aliases,
      placeName: (json['place_name'] ?? '').toString(),
      placeType: (json['place_type'] ?? 'atrativo_cultural').toString(),
      capacityInstantaneous: _positiveIntOrNull(json['capacity_instantaneous']),
      capacityDaily: _positiveIntOrNull(json['capacity_daily']),
      capacityShifts: shifts,
      maxPaxPerGuide: _positiveIntOrNull(json['max_pax_per_guide']),
      sourceNorm: (json['source_norm'] ?? '').toString(),
      capacityStatus: (json['capacity_status'] ?? 'estimativa_operacional')
          .toString(),
      managingAuthority: (json['managing_authority'] as String?)?.trim(),
      version: (json['version'] as num?)?.toInt() ?? 1,
      effectiveFrom:
          _parseDateOrNull(json['effective_from']) ?? DateTime.utc(2026, 1, 1),
      effectiveUntil: _parseDateOrNull(json['effective_until']),
      isActive: json['is_active'] == true,
      notes: (json['notes'] ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'place_id': placeId ?? '',
      'place_slug': placeSlug,
      'aliases': aliases,
      'place_name': placeName,
      'place_type': placeType,
      'capacity_instantaneous': capacityInstantaneous,
      'capacity_daily': capacityDaily,
      'capacity_shifts': capacityShifts.map((s) => s.toJson()).toList(),
      'max_pax_per_guide': maxPaxPerGuide,
      'source_norm': sourceNorm,
      'capacity_status': capacityStatus,
      'managing_authority': managingAuthority,
      'version': version,
      'effective_from': effectiveFrom.toUtc().toIso8601String(),
      'effective_until': effectiveUntil?.toUtc().toIso8601String(),
      'is_active': isActive,
      'notes': notes,
    };
  }
}

/// Capacidade efetiva resolvida para um [Place] (tabela unificada + fallback local).
class EffectiveCapacity {
  const EffectiveCapacity({
    required this.instantaneousLimit,
    this.dailyQuota,
    this.shifts = const [],
    this.maxPaxPerGuide,
    this.sourceNorm,
    required this.capacityStatus,
    this.version,
    this.effectiveFrom,
    required this.isFromNormativeTable,
    this.managingAuthority,
  });

  final int instantaneousLimit;
  final int? dailyQuota;
  final List<CapacityShift> shifts;
  final int? maxPaxPerGuide;
  final String? sourceNorm;
  final String capacityStatus;
  final int? version;
  final DateTime? effectiveFrom;
  final bool isFromNormativeTable;

  /// Órgão gestor do registro normativo (`pej_naturatins`, `apa_jalapao`,
  /// `privado`…). Nulo sem registro na tabela.
  final String? managingAuthority;

  String get statusLabel {
    switch (capacityStatus) {
      case 'normativa_vigente':
        return 'Norma vigente';
      case 'licenca_ambiental':
        return 'Licença ambiental';
      case 'estimativa_operacional':
        return 'Estimativa operacional';
      default:
        return 'Cadastro local';
    }
  }
}

/// Tabela versionada canônica embarcada para operação offline-first,
/// sincronizada com PocketBase `normative_capacities` quando online.
class NormativeCapacityCatalog {
  NormativeCapacityCatalog._();

  static const String tableVersion = '2026.11.22';

  static const Map<String, String> _diacriticMap = {
    'á': 'a',
    'à': 'a',
    'â': 'a',
    'ã': 'a',
    'ä': 'a',
    'é': 'e',
    'è': 'e',
    'ê': 'e',
    'ë': 'e',
    'í': 'i',
    'ì': 'i',
    'î': 'i',
    'ï': 'i',
    'ó': 'o',
    'ò': 'o',
    'ô': 'o',
    'õ': 'o',
    'ö': 'o',
    'ú': 'u',
    'ù': 'u',
    'û': 'u',
    'ü': 'u',
    'ç': 'c',
    'ñ': 'n',
  };

  /// Normaliza nome/slug para comparação estável entre app, Hub e PocketBase.
  static String normalizePlaceSlug(String raw) {
    final lower = raw.trim().toLowerCase();
    final buffer = StringBuffer();
    for (final rune in lower.runes) {
      final ch = String.fromCharCode(rune);
      buffer.write(_diacriticMap[ch] ?? ch);
    }
    return buffer
        .toString()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
        .replaceAll(RegExp(r'^-+|-+$'), '');
  }

  /// Registros versionados canônicos — espelho 1:1 de
  /// `data/capacity/normative_capacities_v1.json`.
  static final List<NormativeCapacity> defaultEntries = [
    NormativeCapacity(
      placeSlug: 'dunas-do-jalapao',
      aliases: const ['dunas-do-jalapao', 'dunas'],
      placeName: 'Dunas do Jalapao',
      placeType: 'atrativo_cultural',
      capacityInstantaneous: null,
      capacityDaily: 300,
      maxPaxPerGuide: 10,
      sourceNorm: 'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
      capacityStatus: 'revogada',
      managingAuthority: 'pej_naturatins',
      version: 1,
      effectiveFrom: DateTime.utc(2021, 7, 9, 3),
      effectiveUntil: DateTime.utc(2023, 10, 31, 2, 59, 59),
      isActive: false,
      notes: 'Historico normativo revogado; preservado apenas para trilha de auditoria.',
    ),
    NormativeCapacity(
      placeSlug: 'dunas-do-jalapao',
      aliases: const ['dunas-do-jalapao', 'dunas'],
      placeName: 'Dunas do Jalapao',
      placeType: 'atrativo_cultural',
      capacityInstantaneous: null,
      capacityDaily: 500,
      capacityShifts: const [
        CapacityShift(
          shift: 'manha',
          quota: 200,
          entryWindow: '06:00-10:00',
          maxExit: '11:00',
        ),
        CapacityShift(
          shift: 'tarde',
          quota: 300,
          entryWindow: '14:00-17:30',
          maxExit: '18:30',
        ),
      ],
      maxPaxPerGuide: 12,
      sourceNorm: 'IN Naturatins n. 010/2023 (DOE-TO 6.441, 31/10/2023), art. 3o — REVOGADA pelo art. 10 da IN Naturatins n. 02/2024',
      capacityStatus: 'revogada',
      managingAuthority: 'pej_naturatins',
      version: 2,
      effectiveFrom: DateTime.utc(2024, 1, 1, 3),
      effectiveUntil: DateTime.utc(2024, 5, 20, 2, 59, 59),
      isActive: false,
      notes: 'Historico normativo revogado; substituida pela IN Naturatins n. 02/2024.',
    ),
    NormativeCapacity(
      placeSlug: 'dunas-do-jalapao',
      aliases: const ['dunas-do-jalapao', 'dunas'],
      placeName: 'Dunas do Jalapao',
      placeType: 'atrativo_cultural',
      capacityInstantaneous: null,
      capacityDaily: 600,
      capacityShifts: const [
        CapacityShift(
          shift: 'manha',
          quota: 200,
          entryWindow: '06:00-10:00',
          maxExit: '11:00',
        ),
        CapacityShift(
          shift: 'tarde',
          quota: 400,
          entryWindow: '14:00-17:30',
          maxExit: '18:30',
        ),
      ],
      maxPaxPerGuide: 12,
      sourceNorm: 'IN Naturatins n. 02/2024 (DOE-TO 6.574, 21/05/2024), arts. 3o, 4o e 5o',
      capacityStatus: 'normativa_vigente',
      managingAuthority: 'pej_naturatins',
      version: 3,
      effectiveFrom: DateTime.utc(2024, 5, 21, 3),
      isActive: true,
      notes: 'Cota diaria vigente no PEJ: 600/dia (200 manha + 400 tarde; ate 15%/periodo desacompanhados; tolerancia 15 min).',
    ),
    NormativeCapacity(
      placeSlug: 'serra-do-espirito-santo',
      aliases: const ['serra-do-espirito-santo', 'morro-do-espirito-santo'],
      placeName: 'Serra do Espirito Santo',
      placeType: 'atrativo_cultural',
      capacityInstantaneous: null,
      capacityDaily: 200,
      maxPaxPerGuide: 10,
      sourceNorm: 'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
      capacityStatus: 'revogada',
      managingAuthority: 'pej_naturatins',
      version: 1,
      effectiveFrom: DateTime.utc(2021, 7, 9, 3),
      effectiveUntil: DateTime.utc(2023, 10, 31, 2, 59, 59),
      isActive: false,
      notes: 'Historico normativo revogado.',
    ),
    NormativeCapacity(
      placeSlug: 'serra-do-espirito-santo',
      aliases: const ['serra-do-espirito-santo', 'morro-do-espirito-santo'],
      placeName: 'Serra do Espirito Santo',
      placeType: 'atrativo_cultural',
      capacityInstantaneous: null,
      capacityDaily: 250,
      capacityShifts: const [
        CapacityShift(shift: 'manha', entryWindow: '05:00-09:00'),
        CapacityShift(shift: 'tarde', entryWindow: '14:00-16:00'),
      ],
      maxPaxPerGuide: 12,
      sourceNorm: 'IN Naturatins n. 010/2023 (DOE-TO 6.441, 31/10/2023), art. 3o — REVOGADA pelo art. 10 da IN Naturatins n. 02/2024',
      capacityStatus: 'revogada',
      managingAuthority: 'pej_naturatins',
      version: 2,
      effectiveFrom: DateTime.utc(2024, 1, 1, 3),
      effectiveUntil: DateTime.utc(2024, 5, 20, 2, 59, 59),
      isActive: false,
      notes: 'Historico normativo revogado; substituida pela IN Naturatins n. 02/2024.',
    ),
    NormativeCapacity(
      placeSlug: 'serra-do-espirito-santo',
      aliases: const ['serra-do-espirito-santo', 'morro-do-espirito-santo'],
      placeName: 'Serra do Espirito Santo',
      placeType: 'atrativo_cultural',
      capacityInstantaneous: null,
      capacityDaily: 250,
      capacityShifts: const [
        CapacityShift(shift: 'manha', entryWindow: '05:00-09:00'),
        CapacityShift(shift: 'tarde', entryWindow: '14:00-16:00'),
      ],
      maxPaxPerGuide: 12,
      sourceNorm: 'IN Naturatins n. 02/2024 (DOE-TO 6.574, 21/05/2024), arts. 3o, 4o e 5o',
      capacityStatus: 'normativa_vigente',
      managingAuthority: 'pej_naturatins',
      version: 3,
      effectiveFrom: DateTime.utc(2024, 5, 21, 3),
      isActive: true,
      notes: 'Cota diaria vigente no PEJ: 250/dia (ate 15%/periodo desacompanhados).',
    ),
    NormativeCapacity(
      placeSlug: 'cachoeira-da-velha',
      aliases: const ['cachoeira-da-velha'],
      placeName: 'Cachoeira da Velha',
      placeType: 'cachoeira',
      capacityInstantaneous: null,
      capacityDaily: 300,
      maxPaxPerGuide: 10,
      sourceNorm: 'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
      capacityStatus: 'revogada',
      managingAuthority: 'apa_jalapao',
      version: 1,
      effectiveFrom: DateTime.utc(2021, 7, 9, 3),
      effectiveUntil: DateTime.utc(2023, 10, 31, 2, 59, 59),
      isActive: false,
      notes: 'Referencia historica revogada; APA Jalapao sem cota diaria fixada na IN 02/2024.',
    ),
    NormativeCapacity(
      placeSlug: 'cachoeira-da-velha',
      aliases: const ['cachoeira-da-velha'],
      placeName: 'Cachoeira da Velha',
      placeType: 'cachoeira',
      capacityInstantaneous: null,
      capacityDaily: null,
      maxPaxPerGuide: 10,
      sourceNorm: 'APA Jalapao — sem cota diaria vigente apos revogacao da INC 03/2021; limite de grupo: Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o',
      capacityStatus: 'estimativa_operacional',
      managingAuthority: 'apa_jalapao',
      version: 2,
      effectiveFrom: DateTime.utc(2024, 5, 21, 3),
      isActive: true,
      notes:
          'Aguarda nova norma da APA Jalapao ou licenca ambiental individual.',
    ),
    NormativeCapacity(
      placeSlug: 'prainha-do-rio-novo',
      aliases: const ['prainha-do-rio-novo', 'prainha-rio-novo'],
      placeName: 'Prainha do Rio Novo',
      placeType: 'praia_fluvial',
      capacityInstantaneous: null,
      capacityDaily: 300,
      maxPaxPerGuide: 10,
      sourceNorm: 'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
      capacityStatus: 'revogada',
      managingAuthority: 'apa_jalapao',
      version: 1,
      effectiveFrom: DateTime.utc(2021, 7, 9, 3),
      effectiveUntil: DateTime.utc(2023, 10, 31, 2, 59, 59),
      isActive: false,
      notes: 'Referencia historica revogada; prainha na APA Jalapao.',
    ),
    NormativeCapacity(
      placeSlug: 'prainha-do-rio-novo',
      aliases: const ['prainha-do-rio-novo', 'prainha-rio-novo'],
      placeName: 'Prainha do Rio Novo',
      placeType: 'praia_fluvial',
      capacityInstantaneous: null,
      capacityDaily: null,
      maxPaxPerGuide: 10,
      sourceNorm: 'APA Jalapao — sem cota diaria vigente apos revogacao da INC 03/2021; tipo praia_fluvial (Dianopolis Lei 1.558/2023, art. 3o; territorio ASCOFAGAITA)',
      capacityStatus: 'estimativa_operacional',
      managingAuthority: 'apa_jalapao',
      version: 2,
      effectiveFrom: DateTime.utc(2024, 5, 21, 3),
      isActive: true,
      notes: 'Aguarda nova norma da APA Jalapao ou licenca ambiental/acordo comunitario.',
    ),
    NormativeCapacity(
      placeSlug: 'cachoeira-da-formiga',
      aliases: const ['cachoeira-da-formiga', 'cachoeira-do-formiga'],
      placeName: 'Cachoeira da Formiga',
      placeType: 'cachoeira',
      capacityInstantaneous: 25,
      capacityDaily: null,
      maxPaxPerGuide: 10,
      sourceNorm: 'Estimativa operacional unificada (piloto de campo) — pendente conferencia da Licenca Ambiental individual no Naturatins (SNUC art. 15, par. 4o; Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)',
      capacityStatus: 'estimativa_operacional',
      managingAuthority: 'privado',
      version: 1,
      effectiveFrom: DateTime.utc(2026, 11, 22, 3),
      isActive: true,
      notes: 'Unifica o limite simultaneo em 25 banhistas entre app Flutter e Hub (elimina divergencia 25 vs 100) ate conferencia da Licenca Ambiental Naturatins.',
    ),
    NormativeCapacity(
      placeSlug: 'fervedouro-da-ceica',
      aliases: const ['fervedouro-da-ceica', 'fervedouro-ceica'],
      placeName: 'Fervedouro da Ceica',
      placeType: 'fervedouro',
      capacityInstantaneous: 10,
      capacityDaily: null,
      maxPaxPerGuide: 10,
      sourceNorm: 'Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins (Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)',
      capacityStatus: 'estimativa_operacional',
      managingAuthority: 'privado',
      version: 1,
      effectiveFrom: DateTime.utc(2026, 11, 22, 3),
      isActive: true,
      notes: 'Limite operacional simultaneo na agua (ciclo de referencia 20 min); nao equivale a capacidade de suporte ambiental.',
    ),
    NormativeCapacity(
      placeSlug: 'fervedouro-buritis',
      aliases: const [
        'fervedouro-buritis',
        'fervedouro-do-buritis',
        'fervedouro-dos-buritis',
      ],
      placeName: 'Fervedouro Buritis',
      placeType: 'fervedouro',
      capacityInstantaneous: 10,
      capacityDaily: null,
      maxPaxPerGuide: 10,
      sourceNorm: 'Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins (Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)',
      capacityStatus: 'estimativa_operacional',
      managingAuthority: 'privado',
      version: 1,
      effectiveFrom: DateTime.utc(2026, 11, 22, 3),
      isActive: true,
      notes: 'Limite operacional simultaneo na agua (ciclo de referencia 20 min); unifica seletor, painel gestor e operacao.',
    ),
    NormativeCapacity(
      placeSlug: 'fervedouro-beija-flor',
      aliases: const ['fervedouro-beija-flor', 'fervedouro-do-beija-flor'],
      placeName: 'Fervedouro Beija-Flor',
      placeType: 'fervedouro',
      capacityInstantaneous: 10,
      capacityDaily: null,
      maxPaxPerGuide: 10,
      sourceNorm: 'Estimativa operacional (piloto 06/09/2026, ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins',
      capacityStatus: 'estimativa_operacional',
      managingAuthority: 'privado',
      version: 1,
      effectiveFrom: DateTime.utc(2026, 11, 22, 3),
      isActive: true,
      notes: 'Limite operacional simultaneo na agua validado em piloto de campo; pendente conferencia da Licenca Ambiental Naturatins.',
    ),
    NormativeCapacity(
      placeSlug: 'fervedouro-do-encanto',
      aliases: const ['fervedouro-do-encanto', 'fervedouro-encanto'],
      placeName: 'Fervedouro do Encanto',
      placeType: 'fervedouro',
      capacityInstantaneous: 10,
      capacityDaily: null,
      maxPaxPerGuide: 10,
      sourceNorm: 'Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins',
      capacityStatus: 'estimativa_operacional',
      managingAuthority: 'privado',
      version: 1,
      effectiveFrom: DateTime.utc(2026, 11, 22, 3),
      isActive: true,
      notes: 'Limite operacional simultaneo na agua; pendente conferencia da Licenca Ambiental Naturatins.',
    ),
  ];

  static bool _isUsable(NormativeCapacity entry) {
    return entry.isActive && entry.capacityStatus != 'revogada';
  }

  static bool _matchesSlug(NormativeCapacity entry, String targetSlug) {
    if (normalizePlaceSlug(entry.placeSlug) == targetSlug) return true;
    for (final alias in entry.aliases) {
      if (normalizePlaceSlug(alias) == targetSlug) return true;
    }
    return normalizePlaceSlug(entry.placeName) == targetSlug;
  }

  static NormativeCapacity? _pickHighestVersion(
    Iterable<NormativeCapacity> candidates,
  ) {
    NormativeCapacity? best;
    for (final c in candidates) {
      if (best == null || c.version > best.version) {
        best = c;
      }
    }
    return best;
  }

  /// Resolve a capacidade efetiva de um [Place] com precedência determinística:
  /// 1. Registro ativo sincronizado do PocketBase vinculado por `place_id`
  /// 2. Registro ativo sincronizado do PocketBase vinculado por `place_slug`/alias
  /// 3. Registro ativo da tabela canônica embarcada (offline-first)
  /// 4. Fallback para `place.capacityTotal`
  static EffectiveCapacity resolveForPlace(
    Place place, {
    Iterable<NormativeCapacity>? remoteEntries,
  }) {
    final slug = normalizePlaceSlug(place.name);
    final activeRemote = (remoteEntries ?? const <NormativeCapacity>[])
        .where(_isUsable)
        .toList();

    NormativeCapacity? match;
    if (activeRemote.isNotEmpty) {
      if (place.id.isNotEmpty) {
        match = _pickHighestVersion(
          activeRemote.where((e) => e.placeId == place.id),
        );
      }
      match ??= _pickHighestVersion(
        activeRemote.where((e) => _matchesSlug(e, slug)),
      );
    }

    match ??= _pickHighestVersion(
      defaultEntries.where((e) => _isUsable(e) && _matchesSlug(e, slug)),
    );

    if (match == null) {
      return EffectiveCapacity(
        instantaneousLimit: place.capacityTotal,
        capacityStatus: 'cadastro_local',
        isFromNormativeTable: false,
      );
    }

    final instantaneous = match.capacityInstantaneous ?? place.capacityTotal;

    return EffectiveCapacity(
      instantaneousLimit: instantaneous,
      dailyQuota: match.capacityDaily,
      shifts: match.capacityShifts,
      maxPaxPerGuide: match.maxPaxPerGuide,
      sourceNorm: match.sourceNorm,
      capacityStatus: match.capacityStatus,
      version: match.version,
      effectiveFrom: match.effectiveFrom,
      isFromNormativeTable: true,
      managingAuthority: match.managingAuthority,
    );
  }
}

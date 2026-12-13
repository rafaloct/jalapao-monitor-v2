import 'dart:convert';

import 'package:hive/hive.dart';

import '../utils/brt.dart';
import '../utils/secure_id.dart';

class PlaceOfferTemplate {
  final String ref;
  final String category;
  final String title;
  final int defaultEndHour;
  final int defaultEndMinute;

  const PlaceOfferTemplate({
    required this.ref,
    required this.category,
    required this.title,
    required this.defaultEndHour,
    this.defaultEndMinute = 0,
  });
}

class PlaceOfferTemplates {
  static const List<PlaceOfferTemplate> all = [
    PlaceOfferTemplate(
      ref: 'almoco_hoje',
      category: 'meal_today',
      title: 'Almoço hoje',
      defaultEndHour: 15,
    ),
    PlaceOfferTemplate(
      ref: 'jantar_hoje',
      category: 'meal_today',
      title: 'Jantar hoje — encomendar',
      defaultEndHour: 16,
    ),
    PlaceOfferTemplate(
      ref: 'atividade',
      category: 'activity',
      title: 'Atividade',
      defaultEndHour: 17,
    ),
    PlaceOfferTemplate(
      ref: 'evento',
      category: 'event',
      title: 'Evento',
      defaultEndHour: 23,
      defaultEndMinute: 59,
    ),
    PlaceOfferTemplate(
      ref: 'day_use',
      category: 'day_use',
      title: 'Day use hoje',
      defaultEndHour: 18,
    ),
    PlaceOfferTemplate(
      ref: 'transporte',
      category: 'transport',
      title: 'Transporte',
      defaultEndHour: 18,
    ),
    PlaceOfferTemplate(
      ref: 'artesanato',
      category: 'craft',
      title: 'Artesanato',
      defaultEndHour: 18,
    ),
  ];
}

class PlaceOffer {
  final String id;
  final String opId;
  final String placeId;
  final String category;
  final String title;
  final String? body;
  final String? priceText;
  final DateTime validFrom;
  final DateTime validTo;
  final String? meetingPoint;
  final int? maxPax;
  final String contactChannel;
  final List<String> broadcastChannels;
  final String origin;
  final String? templateRef;
  final String sourceRole;
  final String state;
  final String verificationStatus;
  final String deviceId;
  final DateTime updatedAt;
  final bool isSynced;

  const PlaceOffer({
    required this.id,
    required this.opId,
    required this.placeId,
    required this.category,
    required this.title,
    required this.body,
    required this.priceText,
    required this.validFrom,
    required this.validTo,
    required this.meetingPoint,
    required this.maxPax,
    required this.contactChannel,
    required this.broadcastChannels,
    required this.origin,
    required this.templateRef,
    required this.sourceRole,
    required this.state,
    required this.verificationStatus,
    required this.deviceId,
    required this.updatedAt,
    required this.isSynced,
  });

  factory PlaceOffer.structured({
    required String placeId,
    required PlaceOfferTemplate template,
    required String deviceId,
    String? priceText,
    String? meetingPoint,
    int? maxPax,
    DateTime? validFrom,
    DateTime? validTo,
  }) {
    final from = (validFrom ?? DateTime.now()).toUtc();
    final civilToday = brtToday();
    final until =
        (validTo ??
                brtDayStart(civilToday).add(
                  Duration(
                    hours: template.defaultEndHour,
                    minutes: template.defaultEndMinute,
                  ),
                ))
            .toUtc();
    if (!until.isAfter(from)) {
      throw ArgumentError('validTo deve ser posterior a validFrom');
    }
    final cleanPrice = priceText?.trim() ?? '';
    final cleanMeetingPoint = meetingPoint?.trim() ?? '';
    if (cleanPrice.length > 40) {
      throw ArgumentError('Preço deve ter no máximo 40 caracteres');
    }
    if (cleanMeetingPoint.length > 80) {
      throw ArgumentError('Ponto de encontro deve ter no máximo 80 caracteres');
    }
    if (maxPax != null && maxPax < 1) {
      throw ArgumentError('Quantidade de vagas deve ser maior que zero');
    }
    final id = SecureIds.short();
    return PlaceOffer(
      id: id,
      opId: 'offer_${SecureIds.uuidV4()}',
      placeId: placeId,
      category: template.category,
      title: template.title,
      body: null,
      priceText: cleanPrice.isEmpty ? null : cleanPrice,
      validFrom: from,
      validTo: until,
      meetingPoint: cleanMeetingPoint.isEmpty ? null : cleanMeetingPoint,
      maxPax: maxPax,
      contactChannel: 'on_site',
      broadcastChannels: const ['fila_page', 'tv', 'hub_feed', 'guide_feed'],
      origin: 'structured',
      templateRef: template.ref,
      sourceRole: 'operador',
      state: 'published',
      verificationStatus: 'unverified',
      deviceId: deviceId,
      updatedAt: DateTime.now().toUtc(),
      isSynced: false,
    );
  }

  bool isActiveAt(DateTime now) =>
      state == 'published' && !now.isBefore(validFrom) && !now.isAfter(validTo);

  PlaceOffer copyWith({String? state, bool? isSynced, DateTime? updatedAt}) {
    return PlaceOffer(
      id: id,
      opId: opId,
      placeId: placeId,
      category: category,
      title: title,
      body: body,
      priceText: priceText,
      validFrom: validFrom,
      validTo: validTo,
      meetingPoint: meetingPoint,
      maxPax: maxPax,
      contactChannel: contactChannel,
      broadcastChannels: broadcastChannels,
      origin: origin,
      templateRef: templateRef,
      sourceRole: sourceRole,
      state: state ?? this.state,
      verificationStatus: verificationStatus,
      deviceId: deviceId,
      updatedAt: updatedAt ?? this.updatedAt,
      isSynced: isSynced ?? this.isSynced,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'op_id': opId,
    'place_id': placeId,
    'category': category,
    'title': title,
    'body': body ?? '',
    'price_text': priceText ?? '',
    'valid_from': validFrom.toUtc().toIso8601String(),
    'valid_to': validTo.toUtc().toIso8601String(),
    'meeting_point': meetingPoint ?? '',
    'max_pax': maxPax,
    'contact_channel': contactChannel,
    'broadcast_channels': broadcastChannels,
    'origin': origin,
    'template_ref': templateRef ?? '',
    'requires_min_pax': null,
    'source_role': sourceRole,
    'source_ref': '',
    'state': state,
    'verification_status': verificationStatus,
    'verified_by': '',
    'notes': '',
    'device_id': deviceId,
    'source': 'app_tablet',
    'updated_at': updatedAt.toUtc().toIso8601String(),
  };

  Map<String, dynamic> toLocalJson() => {...toJson(), 'is_synced': isSynced};

  factory PlaceOffer.fromJson(Map<String, dynamic> json) {
    DateTime readDate(String field) =>
        DateTime.parse(json[field] as String).toUtc();
    return PlaceOffer(
      id: json['id'] as String,
      opId: json['op_id'] as String? ?? '',
      placeId: json['place_id'] as String? ?? '',
      category: json['category'] as String? ?? 'other',
      title: json['title'] as String? ?? '',
      body: _nullableText(json['body']),
      priceText: _nullableText(json['price_text']),
      validFrom: readDate('valid_from'),
      validTo: readDate('valid_to'),
      meetingPoint: _nullableText(json['meeting_point']),
      maxPax: (json['max_pax'] as num?)?.toInt(),
      contactChannel: json['contact_channel'] as String? ?? 'on_site',
      broadcastChannels: List<String>.from(
        json['broadcast_channels'] as List? ?? const [],
      ),
      origin: json['origin'] as String? ?? 'structured',
      templateRef: _nullableText(json['template_ref']),
      sourceRole: json['source_role'] as String? ?? 'operador',
      state: json['state'] as String? ?? 'published',
      verificationStatus:
          json['verification_status'] as String? ?? 'unverified',
      deviceId: json['device_id'] as String? ?? '',
      updatedAt: readDate('updated_at'),
      isSynced: json['is_synced'] as bool? ?? true,
    );
  }

  static String? _nullableText(Object? value) {
    final text = value is String ? value.trim() : '';
    return text.isEmpty ? null : text;
  }
}

class PlaceOfferStore {
  static const String storageKey = 'place_offers_local';

  final Box _config;

  PlaceOfferStore(this._config);

  List<PlaceOffer> readAll() {
    final raw = _config.get(storageKey);
    if (raw is! String || raw.isEmpty) return <PlaceOffer>[];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return <PlaceOffer>[];
      return [
        for (final item in decoded)
          if (item is Map) PlaceOffer.fromJson(Map<String, dynamic>.from(item)),
      ]..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    } catch (_) {
      return <PlaceOffer>[];
    }
  }

  List<PlaceOffer> forPlace(String placeId) =>
      readAll().where((offer) => offer.placeId == placeId).toList();

  List<PlaceOffer> pending() =>
      readAll().where((offer) => !offer.isSynced).toList();

  Future<void> put(PlaceOffer offer) async {
    final all = readAll();
    final index = all.indexWhere((item) => item.id == offer.id);
    if (index >= 0) {
      all[index] = offer;
    } else {
      all.add(offer);
    }
    await _write(all);
  }

  Future<void> mergeRemote(Iterable<PlaceOffer> remote) async {
    final all = readAll();
    for (final incoming in remote) {
      final localIndex = all.indexWhere((item) => item.id == incoming.id);
      if (localIndex < 0) {
        all.add(incoming);
      } else if (all[localIndex].isSynced) {
        all[localIndex] = incoming;
      }
    }
    await _write(all);
  }

  Future<void> markSynced(String id) async {
    final all = readAll();
    final index = all.indexWhere((offer) => offer.id == id);
    if (index >= 0) {
      all[index] = all[index].copyWith(isSynced: true);
      await _write(all);
    }
  }

  Future<void> _write(List<PlaceOffer> offers) => _config.put(
    storageKey,
    jsonEncode(offers.map((offer) => offer.toLocalJson()).toList()),
  );
}

import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
// GlobalMaterialLocalizations vem do material_ui — já inclui Cupertino+Widgets
import 'package:hive_flutter/hive_flutter.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'db/outbox_store.dart';
import 'models/place.dart';
import 'models/place_visit.dart';
import 'models/reservation.dart';
import 'models/visit.dart';
import 'providers/place_provider.dart';
import 'providers/visit_provider.dart';
import 'screens/counter_screen.dart';
import 'screens/dashboard_screen.dart';
import 'screens/onboarding_screen.dart';
import 'screens/place_reservation_screen.dart';
import 'screens/session_selector_screen.dart';
import 'services/auth_service.dart';
import 'theme/jalapao_theme.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Fontes Outfit já estão empacotadas em assets/fonts/ — evita chamadas de rede no boot offline.
  GoogleFonts.config.allowRuntimeFetching = false;

  // Force landscape orientation
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.landscapeLeft,
    DeviceOrientation.landscapeRight,
  ]);

  // Initialize Hive
  await Hive.initFlutter();
  if (!Hive.isAdapterRegistered(0)) Hive.registerAdapter(VisitAdapter());
  if (!Hive.isAdapterRegistered(1)) Hive.registerAdapter(PlaceAdapter());
  if (!Hive.isAdapterRegistered(2)) Hive.registerAdapter(PlaceVisitAdapter());
  if (!Hive.isAdapterRegistered(3)) Hive.registerAdapter(ReservationAdapter());

  final visitsBox = await Hive.openBox<Visit>('visits');
  final placesBox = await Hive.openBox<Place>('places');
  final placeVisitsBox = await Hive.openBox<PlaceVisit>('place_visits');
  final reservationsBox = await Hive.openBox<Reservation>('reservations');
  final configBox = await Hive.openBox('config');

  // SYNC-01: outbox transacional SQLite (Drift, isolate, WAL). Sem ela o
  // SyncService degrada para a varredura legada por `isSynced` — o tablet
  // nunca fica sem caminho de sync.
  OutboxStore? outbox;
  try {
    outbox = await OutboxStore.open();
  } catch (e) {
    debugPrint('Outbox SQLite indisponível — fallback para varredura Hive: $e');
  }

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider(
          create: (_) => VisitProvider(
            visitsBox,
            configBox,
            outbox: outbox,
            placesBox: placesBox,
            placeVisitsBox: placeVisitsBox,
            reservationsBox: reservationsBox,
          ),
        ),
        ChangeNotifierProvider(
          create: (_) => PlaceProvider(
            placesBox,
            placeVisitsBox,
            reservationsBox,
            configBox,
            outbox: outbox,
            visitsBox: visitsBox,
          ),
        ),
        ChangeNotifierProvider(create: (_) => AuthService(configBox)),
      ],
      child: const JalapaoApp(),
    ),
  );
}

class JalapaoApp extends StatelessWidget {
  const JalapaoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Jalapão Monitor 2.1-beta',
      debugShowCheckedModeBanner: false,
      theme: JalapaoTheme.themeData,
      // Força pt_BR: 24h em TimeOfDay.format, seletor de data/hora em português
      locale: const Locale('pt', 'BR'),
      // delegates do material_ui incluem GlobalCupertinoLocalizations (cupertino_ui)
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      supportedLocales: const [Locale('pt', 'BR'), Locale('en')],
      home: const HomeRouter(),
    );
  }
}

/// Roteador principal. Usa `select` granular para não reconstruir a árvore raiz
/// a cada registro de visita/reserva — reage somente a troca de sessão/config.
/// Fluxo: onboarding → seleção de sessão → tela por tipo de local.
class HomeRouter extends StatelessWidget {
  const HomeRouter({super.key});

  static const _reservationTypes = {
    'restaurante',
    'pousada',
    'fazenda',
    'chacaras',
  };

  @override
  Widget build(BuildContext context) {
    final isConfigured = context.select<VisitProvider, bool>(
      (vp) => vp.isConfigured,
    );

    // Passo 1: tablet ainda não configurado → onboarding
    if (!isConfigured) {
      return const OnboardingScreen();
    }

    final routeState = context
        .select<
          PlaceProvider,
          ({String? sessionId, bool hasApproved, String? status, String? type})
        >((pp) {
          final id = pp.activeSessionPlaceId;
          final place = id != null ? pp.getPlace(id) : null;
          return (
            sessionId: id,
            hasApproved: pp.approvedPlaces.isNotEmpty,
            status: place?.status,
            type: place?.type,
          );
        });

    // Passo 2: sessão não selecionada → seleção de local
    if (routeState.sessionId == null) {
      // Tablet fervedouro dedicado: sem places ativos no Hub → DashboardScreen
      if (!routeState.hasApproved) {
        return const DashboardScreen();
      }
      return const SessionSelectorScreen();
    }

    // Passo 3: valida que o local ainda existe e está ativo
    if (routeState.status != 'active') {
      // Local foi desativado/removido → volta para seleção
      final placeProvider = context.read<PlaceProvider>();
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => placeProvider.clearActiveSession(),
      );
      return const SessionSelectorScreen();
    }

    // Passo 4: roteia por tipo
    if (routeState.type == 'fervedouro') {
      return const DashboardScreen();
    }
    if (_reservationTypes.contains(routeState.type)) {
      return const PlaceReservationScreen();
    }
    // cachoeira, praia_fluvial, barreira_controle, atrativo_cultural, camping, loja
    return const CounterScreen();
  }
}

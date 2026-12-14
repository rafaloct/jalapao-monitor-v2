import 'dart:async';

import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
// GlobalMaterialLocalizations vem do material_ui — já inclui Cupertino+Widgets
import 'package:hive_flutter/hive_flutter.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'db/outbox_store.dart';
import 'db/print_job_store.dart';
import 'models/daily_close.dart';
import 'models/enterprise_receipt.dart';
import 'models/place.dart';
import 'models/place_visit.dart';
import 'models/reservation.dart';
import 'models/visit.dart';
import 'providers/enterprise_provider.dart';
import 'providers/place_provider.dart';
import 'providers/visit_provider.dart';
import 'screens/counter_screen.dart';
import 'screens/dashboard_screen.dart';
import 'screens/onboarding_screen.dart';
import 'screens/place_reservation_screen.dart';
import 'screens/session_selector_screen.dart';
import 'services/auth_service.dart';
import 'services/printer/print_queue_service.dart';
import 'services/printer/printer_manager.dart';
import 'theme/jalapao_theme.dart';
import 'services/device_session.dart';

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
  if (!Hive.isAdapterRegistered(4)) {
    Hive.registerAdapter(EnterpriseReceiptAdapter());
  }
  if (!Hive.isAdapterRegistered(5)) Hive.registerAdapter(DailyCloseAdapter());

  final visitsBox = await Hive.openBox<Visit>('visits');
  final placesBox = await Hive.openBox<Place>('places');
  final placeVisitsBox = await Hive.openBox<PlaceVisit>('place_visits');
  final reservationsBox = await Hive.openBox<Reservation>('reservations');
  final receiptsBox = await Hive.openBox<EnterpriseReceipt>('receipts');
  final dailyClosesBox = await Hive.openBox<DailyClose>('daily_closes');
  final configBox = await Hive.openBox('config');

  // Conta do posto (token enviado por todos os clientes PocketBase do app).
  // Só lê o armazenamento seguro; sem conta, o app segue como antes.
  try {
    await DeviceSession.instance.restore();
  } catch (e) {
    debugPrint('Conta do posto indisponível: $e');
  }

  // SYNC-01: outbox transacional SQLite (Drift, isolate, WAL). Sem ela o
  // SyncService degrada para a varredura legada por `isSynced` — o tablet
  // nunca fica sem caminho de sync.
  OutboxStore? outbox;
  try {
    outbox = await OutboxStore.open();
  } catch (e) {
    debugPrint('Outbox SQLite indisponível — fallback para varredura Hive: $e');
  }

  // PRN-01: adapter de impressora do empreendimento + fila física durável
  // (mesmo SQLite da outbox). Sem vínculo o manager cai em `unpaired` — o
  // fluxo de campo nunca bloqueia no periférico.
  final printerManager = PrinterManager(configBox: configBox);
  PrintQueueService? printQueue;
  PrintJobStore? printJobs;
  if (outbox != null) {
    printJobs = PrintJobStore(outbox.database);
    printQueue = PrintQueueService(printJobs, printerManager, outbox);
    unawaited(printQueue.recoverAndDrain());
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
        ChangeNotifierProvider<DeviceSession>.value(
          value: DeviceSession.instance,
        ),
        // RES-01: recibos + fechamento do empreendimento — compõe com
        // PlaceProvider na tela; ausente nos testes de widget (Provider<T?>).
        ChangeNotifierProvider(
          create: (_) => EnterpriseProvider(
            reservationsBox: reservationsBox,
            receiptsBox: receiptsBox,
            closesBox: dailyClosesBox,
            configBox: configBox,
            outbox: outbox,
            printQueue: printQueue,
            printJobs: printJobs,
          ),
        ),
        ChangeNotifierProvider.value(value: printerManager),
        Provider<PrintQueueService?>.value(value: printQueue),
        Provider<OutboxStore?>.value(value: outbox),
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
        return const _NoApprovedPlaceFallback();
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

    // Passo 4: roteia por tipo (matriz canônica em Place.flowOf)
    switch (Place.flowOf(routeState.type)) {
      case PlaceFlow.fervedouro:
        return const DashboardScreen();
      case PlaceFlow.reservation:
        return const PlaceReservationScreen();
      case PlaceFlow.counter:
        // cachoeira, praia_fluvial, barreira_controle, atrativo_cultural, loja
        return const CounterScreen();
    }
  }
}

/// Tablet sem local aprovado: mantém o Dashboard (tablet fervedouro dedicado)
/// mas exibe o motivo ao operador em vez de um fallback silencioso.
class _NoApprovedPlaceFallback extends StatelessWidget {
  const _NoApprovedPlaceFallback();

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Material(
          color: JalapaoTheme.surface,
          child: SafeArea(
            bottom: false,
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: const BoxDecoration(
                border: Border(
                  bottom: BorderSide(color: JalapaoTheme.warn, width: 2),
                ),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.warning_amber_rounded,
                    color: JalapaoTheme.warn,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Nenhum local aprovado vinculado a este tablet',
                          style: TextStyle(
                            color: JalapaoTheme.textPrimary,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'Peça ao gestor para aprovar e vincular um local. '
                          'Enquanto isso, o painel abre no modo padrão de fervedouro.',
                          style: TextStyle(
                            color: JalapaoTheme.textMuted,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        Expanded(
          child: MediaQuery.removePadding(
            context: context,
            removeTop: true,
            child: const DashboardScreen(),
          ),
        ),
      ],
    );
  }
}

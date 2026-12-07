import 'package:hive/hive.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/place_provider.dart';
import '../services/printer/escpos_renderer.dart';
import '../services/printer/print_queue_service.dart';
import '../services/printer/printer_adapter.dart';
import '../services/printer/printer_config.dart';
import '../services/printer/printer_manager.dart';
import '../theme/jalapao_theme.dart';
import '../widgets/screen_header.dart';

/// Painel de configuração da impressora térmica por empreendimento (PRN-01,
/// spec §7): vínculo `printer_ref` + transporte + endereço + capacidades
/// **declaradas** — tudo configuração local do tablet, nada trafega na API.
class PrinterSettingsScreen extends StatefulWidget {
  const PrinterSettingsScreen({super.key});

  @override
  State<PrinterSettingsScreen> createState() => _PrinterSettingsScreenState();
}

class _PrinterSettingsScreenState extends State<PrinterSettingsScreen> {
  PrinterTransport _transport = PrinterTransport.lan;
  final _hostCtrl = TextEditingController();
  final _portCtrl = TextEditingController(text: '9100');

  int _paperWidthMm = 80;
  bool _supportsQr = true;
  bool _hasCutter = true;
  bool _canQueryStatus = false;

  List<PrinterCandidate> _candidates = const [];
  PrinterCandidate? _selected;
  bool _discovering = false;
  bool _saving = false;
  String? _notice;

  @override
  void initState() {
    super.initState();
    final existing = _readExisting();
    if (existing != null) {
      _transport = existing.transport;
      _hostCtrl.text = existing.host ?? '';
      _portCtrl.text = '${existing.port ?? 9100}';
      _paperWidthMm = existing.paperWidthMm;
      _supportsQr = existing.supportsQr;
      _hasCutter = existing.hasCutter;
      _canQueryStatus = existing.canQueryStatus;
      if (existing.isAddressable) {
        _selected = PrinterCandidate(
          transport: existing.transport,
          label: existing.label ?? existing.printerRef,
          host: existing.host,
          port: existing.port,
          devicePath: existing.devicePath,
          macAddress: existing.macAddress,
        );
      }
    }
  }

  String? get _placeId => context.read<PlaceProvider>().activeSessionPlaceId;

  PrinterConfig? _readExisting() {
    final box = Hive.box('config');
    return PrinterConfigStore.read(box, placeId: _placeId);
  }

  Future<void> _discover() async {
    setState(() {
      _discovering = true;
      _candidates = const [];
      _notice = null;
    });
    final manager = context.read<PrinterManager>();
    final found = await manager.discover(
      transport: _transport,
      host: _transport == PrinterTransport.lan ? _hostCtrl.text : null,
      port: _transport == PrinterTransport.lan
          ? int.tryParse(_portCtrl.text.trim())
          : null,
    );
    if (!mounted) return;
    setState(() {
      _discovering = false;
      _candidates = found;
      if (found.isEmpty) {
        _notice = _transport == PrinterTransport.lan
            ? 'Nenhuma resposta em ${_hostCtrl.text.trim()}:'
                  '${_portCtrl.text.trim()} — confira IP e porta.'
            : 'Nenhum periférico encontrado neste transporte.';
      }
    });
  }

  Future<void> _save() async {
    final candidate = _selected;
    if (candidate == null || candidate.transport != _transport) {
      setState(() => _notice = 'Descubra e selecione um periférico antes.');
      return;
    }
    setState(() {
      _saving = true;
      _notice = null;
    });
    final config = PrinterConfig(
      printerRef: 'prn_${DateTime.now().millisecondsSinceEpoch}',
      transport: candidate.transport,
      host: candidate.host,
      port: candidate.port,
      devicePath: candidate.devicePath,
      macAddress: candidate.macAddress,
      label: candidate.label,
      paperWidthMm: _paperWidthMm,
      supportsQr: _supportsQr,
      hasCutter: _hasCutter,
      canQueryStatus: _canQueryStatus,
    );
    final box = Hive.box('config');
    await PrinterConfigStore.write(box, config, placeId: _placeId);
    if (!mounted) return;
    await context.read<PrinterManager>().applyConfig(config);
    if (!mounted) return;
    setState(() {
      _saving = false;
      _notice = 'Impressora vinculada: ${candidate.label}';
    });
  }

  Future<void> _unpair() async {
    final box = Hive.box('config');
    await PrinterConfigStore.clear(box, placeId: _placeId);
    if (!mounted) return;
    await context.read<PrinterManager>().applyConfig(null);
    if (!mounted) return;
    setState(() {
      _selected = null;
      _candidates = const [];
      _notice = 'Vínculo removido — tablet segue sem impressora.';
    });
  }

  Future<void> _testPrint() async {
    final queue = context.read<PrintQueueService?>();
    if (queue == null) {
      setState(() => _notice = 'Fila de impressão indisponível neste tablet.');
      return;
    }
    final place = context.read<PlaceProvider>();
    final doc = EscPosRenderer.render(
      ReceiptPrintData(
        kind: PrintDocumentKind.queueTicket,
        placeName: 'Teste de impressão',
        ticketLabel: 'T-001',
        paxQty: 1,
        verifyCode: 'TESTE0000000000',
      ),
      jobRef: 'prj_teste',
      paperWidthMm: _paperWidthMm,
    );
    final result = await queue.enqueue(
      EnqueuePrintRequest(
        documentKind: 'queue_ticket',
        linkedRef: 'selftest',
        payload: doc.payload,
        qrPayload: doc.qrPayload,
        cut: doc.cut,
        placeId: _placeId,
        deviceId: place.tabletId.isEmpty ? null : place.tabletId,
      ),
    );
    if (!mounted) return;
    setState(() {
      _notice = result.printed
          ? 'Via de teste enviada à impressora.'
          : 'Job ${result.jobRef} enfileirado — sai quando o canal abrir.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final manager = context.watch<PrinterManager>();
    final existing = _readExisting();

    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      body: SafeArea(
        child: Column(
          children: [
            ScreenHeader(
              leading: const BackButton(color: JalapaoTheme.textPrimary),
              title: const Text('IMPRESSORA DO EMPREENDIMENTO'),
              subtitle: Text(
                _placeId != null
                    ? 'Vínculo vale para o local desta sessão'
                    : 'Sem sessão ativa — vínculo padrão do tablet',
              ),
            ),
            Expanded(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 860),
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 40),
                    children: [
                      _statusCard(manager),
                      const SizedBox(height: 14),
                      _transportCard(),
                      const SizedBox(height: 14),
                      _discoveryCard(),
                      const SizedBox(height: 14),
                      _capabilitiesCard(),
                      if (_notice != null) ...[
                        const SizedBox(height: 14),
                        Text(
                          _notice!,
                          style: const TextStyle(
                            color: JalapaoTheme.textPrimary,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                      const SizedBox(height: 18),
                      Row(
                        children: [
                          Expanded(
                            child: ElevatedButton.icon(
                              onPressed: _saving ? null : _save,
                              icon: const Icon(Icons.link),
                              label: Text(_saving ? 'VINCULANDO…' : 'VINCULAR'),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _testPrint,
                              icon: const Icon(Icons.print),
                              label: const Text('TESTE'),
                            ),
                          ),
                          if (existing != null) ...[
                            const SizedBox(width: 12),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _unpair,
                                icon: const Icon(
                                  Icons.link_off,
                                  color: JalapaoTheme.danger,
                                ),
                                label: const Text(
                                  'DESVINCULAR',
                                  style: TextStyle(color: JalapaoTheme.danger),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _statusCard(PrinterManager manager) {
    return _Card(
      title: 'STATUS',
      child: FutureBuilder<PrinterStatus>(
        future: manager.status,
        builder: (context, snap) {
          final s = snap.data;
          final state = s?.state ?? PrinterAdapterState.unpaired;
          final (label, color) = switch (state) {
            PrinterAdapterState.ready => ('PRONTA', JalapaoTheme.ok),
            PrinterAdapterState.printing => ('IMPRIMINDO', JalapaoTheme.info),
            PrinterAdapterState.connecting => ('CONECTANDO', JalapaoTheme.info),
            PrinterAdapterState.fault => ('FALHA', JalapaoTheme.danger),
            PrinterAdapterState.unpaired => (
              'SEM IMPRESSORA',
              JalapaoTheme.textMuted,
            ),
            PrinterAdapterState.disconnected => (
              'DESCONECTADA',
              JalapaoTheme.warn,
            ),
          };
          return Row(
            children: [
              Icon(Icons.print, color: color, size: 28),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: TextStyle(
                        color: color,
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                      ),
                    ),
                    Text(
                      s?.detail ??
                          (state == PrinterAdapterState.unpaired
                              ? 'Operação segue — documentos ficam na fila.'
                              : 'Saúde: ${s?.health.name ?? '-'}'),
                      style: const TextStyle(
                        color: JalapaoTheme.textMuted,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Reconectar',
                onPressed: () => manager.connect(),
                icon: const Icon(Icons.refresh),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _transportCard() {
    Widget opt(PrinterTransport t, String label, IconData icon) {
      final selected = _transport == t;
      return Expanded(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: ChoiceChip(
            selected: selected,
            onSelected: (_) => setState(() {
              _transport = t;
              _candidates = const [];
              _selected = null;
            }),
            avatar: Icon(icon, size: 18),
            label: Text(label),
          ),
        ),
      );
    }

    return _Card(
      title: 'TRANSPORTE',
      child: Row(
        children: [
          opt(PrinterTransport.lan, 'REDE (TCP 9100)', Icons.lan),
          opt(PrinterTransport.usb, 'USB OTG', Icons.usb),
          opt(PrinterTransport.bluetooth, 'BLUETOOTH', Icons.bluetooth),
        ],
      ),
    );
  }

  Widget _discoveryCard() {
    return _Card(
      title: 'PERIFÉRICO',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (_transport == PrinterTransport.lan)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                children: [
                  Expanded(
                    flex: 3,
                    child: TextField(
                      controller: _hostCtrl,
                      decoration: const InputDecoration(
                        labelText: 'IP da impressora',
                        hintText: '192.168.0.50',
                        isDense: true,
                      ),
                      keyboardType: TextInputType.number,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: _portCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Porta',
                        isDense: true,
                      ),
                      keyboardType: TextInputType.number,
                    ),
                  ),
                ],
              ),
            ),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: _discovering ? null : _discover,
              icon: _discovering
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.search),
              label: Text(
                _discovering
                    ? 'PROCURANDO…'
                    : _transport == PrinterTransport.lan
                    ? 'SONDAR ENDEREÇO'
                    : 'DESCOBRIR',
              ),
            ),
          ),
          RadioGroup<PrinterCandidate>(
            groupValue: _selected,
            onChanged: (v) => setState(() => _selected = v),
            child: Column(
              children: _candidates
                  .map(
                    (c) => RadioListTile<PrinterCandidate>(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(c.label),
                      subtitle: Text(
                        c.host ?? c.devicePath ?? c.macAddress ?? '',
                        style: const TextStyle(fontSize: 12),
                      ),
                      value: c,
                    ),
                  )
                  .toList(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _capabilitiesCard() {
    return _Card(
      title: 'CAPACIDADES DECLARADAS',
      child: Column(
        children: [
          Row(
            children: [
              const Text('Largura do papel:'),
              const SizedBox(width: 12),
              ChoiceChip(
                label: const Text('58 mm'),
                selected: _paperWidthMm == 58,
                onSelected: (_) => setState(() => _paperWidthMm = 58),
              ),
              const SizedBox(width: 8),
              ChoiceChip(
                label: const Text('80 mm'),
                selected: _paperWidthMm == 80,
                onSelected: (_) => setState(() => _paperWidthMm = 80),
              ),
            ],
          ),
          SwitchListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: const Text('Imprime QR code'),
            value: _supportsQr,
            onChanged: (v) => setState(() => _supportsQr = v),
          ),
          SwitchListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: const Text('Corte automático'),
            value: _hasCutter,
            onChanged: (v) => setState(() => _hasCutter = v),
          ),
          SwitchListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: const Text('Lê status do dispositivo'),
            subtitle: const Text(
              'Só ative se a impressora responder a sonda de status',
              style: TextStyle(fontSize: 12),
            ),
            value: _canQueryStatus,
            onChanged: (v) => setState(() => _canQueryStatus = v),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _hostCtrl.dispose();
    _portCtrl.dispose();
    super.dispose();
  }
}

class _Card extends StatelessWidget {
  final String title;
  final Widget child;

  const _Card({required this.title, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: JalapaoTheme.outline, width: 1.2),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              color: JalapaoTheme.textMuted,
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 1,
            ),
          ),
          const SizedBox(height: 10),
          child,
        ],
      ),
    );
  }
}

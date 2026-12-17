/// Gestão de catálogo pelo gestor — cadastro/edição de produtos de entrada
/// (`ticket_products`, PAY-8) e itens de balcão (`menu_items`, PAY-5) por
/// place, direto do tablet. Substitui o cadastro manual no console admin do
/// PocketBase, que era o único caminho e não escala para operação de campo.
///
/// Online por construção (o catálogo só interessa quando há rede para
/// cobrar): sem conexão a tela mostra erro com retry — nada de cache
/// obsoleto de preço. Desativação em vez de delete: pedidos e tickets já
/// emitidos preservam a referência histórica.
library;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import 'package:provider/provider.dart';

import '../models/ticket_product.dart';
import '../services/auth_service.dart';
import '../services/catalog/catalog_admin_service.dart';
import '../theme/jalapao_theme.dart';

class CatalogManageScreen extends StatefulWidget {
  final String placeId;
  final String placeName;
  final String? placeType;

  /// Injetável em testes; produção usa o gateway PocketBase padrão.
  final CatalogAdminService? service;

  /// Área pública sob gestão Naturatins (`pej_naturatins`): o app não
  /// oferece venda ali mesmo com `payments_mode` ligado — a tela avisa.
  final bool naturatinsManaged;

  const CatalogManageScreen({
    super.key,
    required this.placeId,
    required this.placeName,
    this.placeType,
    this.service,
    this.naturatinsManaged = false,
  });

  @override
  State<CatalogManageScreen> createState() => _CatalogManageScreenState();
}

class _CatalogManageScreenState extends State<CatalogManageScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this);
  late final CatalogAdminService _svc =
      widget.service ??
      CatalogAdminService(
        // Cliente autenticado do gestor: o PocketBase só aceita criar/alterar
        // preços com sessão de gestão (migração SEC-1).
        gateway: PbCatalogGateway(context.read<AuthService>().pb),
      );

  static const Set<String> _lodgingTypes = {'pousada', 'fazenda', 'chacaras'};

  bool get _showDailyRateCard =>
      _lodgingTypes.contains(widget.placeType) ||
      ((_catalog?.dailyRateCents ?? 0) > 0);

  PlaceCatalog? _catalog;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    // FAB depende da aba ativa — reconstrói label/ação na troca.
    _tabs.addListener(() {
      if (mounted) setState(() {});
    });
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final catalog = await _svc.loadCatalog(widget.placeId);
      if (!mounted) return;
      setState(() {
        _catalog = catalog;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error =
            'Sem conexão com o servidor — o catálogo não pôde ser carregado.';
        _loading = false;
      });
    }
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  // ── Ações de ticket_products ─────────────────────────

  Future<void> _editProduct([ManagedTicketProduct? existing]) async {
    final result = await showDialog<_ProductFormResult>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (_) => _ProductFormDialog(existing: existing),
    );
    if (result == null || !mounted) return;
    try {
      await _svc.saveTicketProduct(
        pbId: existing?.pbId,
        placeId: widget.placeId,
        name: result.name,
        priceCents: result.priceCents,
        validHours: result.validHours,
        active: existing?.product.active ?? true,
        sortOrder: result.sortOrder,
        category: result.category,
        exemptionReason: result.exemptionReason,
      );
      _toast(existing == null ? 'Produto cadastrado.' : 'Produto atualizado.');
      await _load();
    } catch (_) {
      _toast('Falha ao salvar — verifique a conexão e tente de novo.');
    }
  }

  Future<void> _toggleProduct(ManagedTicketProduct p) async {
    try {
      await _svc.setTicketProductActive(p.pbId, !p.product.active);
      await _load();
    } catch (_) {
      _toast('Falha ao atualizar — verifique a conexão.');
    }
  }

  // ── Ações de menu_items ──────────────────────────────

  Future<void> _editMenuItem([ManagedMenuItem? existing]) async {
    final result = await showDialog<_MenuItemFormResult>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (_) => _MenuItemFormDialog(existing: existing),
    );
    if (result == null || !mounted) return;
    try {
      await _svc.saveMenuItem(
        pbId: existing?.pbId,
        placeId: widget.placeId,
        category: result.category,
        name: result.name,
        description: result.description,
        priceCents: result.priceCents,
        isAvailable: existing?.item.isAvailable ?? true,
        sortOrder: result.sortOrder,
      );
      _toast(existing == null ? 'Item cadastrado.' : 'Item atualizado.');
      await _load();
    } catch (_) {
      _toast('Falha ao salvar — verifique a conexão e tente de novo.');
    }
  }

  Future<void> _toggleMenuItem(ManagedMenuItem m) async {
    try {
      await _svc.setMenuItemAvailability(m.pbId, !m.item.isAvailable);
      await _load();
    } catch (_) {
      _toast('Falha ao atualizar — verifique a conexão.');
    }
  }

  Future<void> _editDailyRate() async {
    final result = await showDialog<int?>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (_) => _DailyRateDialog(initialCents: _catalog?.dailyRateCents),
    );
    if (result == null || !mounted) return;
    try {
      await _svc.saveDailyRate(placeId: widget.placeId, dailyRateCents: result);
      _toast('Diária padrão atualizada.');
      await _load();
    } catch (_) {
      _toast('Falha ao salvar diária — verifique a conexão.');
    }
  }

  // ── Build ────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Catálogo',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            Text(
              widget.placeName,
              style: const TextStyle(fontSize: 12),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Recarregar',
            onPressed: _load,
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          labelColor: JalapaoTheme.onPrimary,
          unselectedLabelColor: const Color(0xCCFFFFFF),
          indicatorColor: JalapaoTheme.onPrimary,
          indicatorWeight: 3,
          tabs: const [
            Tab(
              text: 'ENTRADA',
              icon: Icon(Icons.confirmation_number, size: 18),
            ),
            Tab(text: 'BALCÃO', icon: Icon(Icons.restaurant_menu, size: 18)),
          ],
        ),
      ),
      body: _buildBody(),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _tabs.index == 0 ? _editProduct() : _editMenuItem(),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
        icon: const Icon(Icons.add),
        label: Text(_tabs.index == 0 ? 'NOVO PRODUTO' : 'NOVO ITEM'),
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.cloud_off, size: 44, color: JalapaoTheme.warn),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 32),
              child: Text(
                _error!,
                textAlign: TextAlign.center,
                style: const TextStyle(color: JalapaoTheme.textMuted),
              ),
            ),
            const SizedBox(height: 12),
            ElevatedButton.icon(
              onPressed: _load,
              icon: const Icon(Icons.refresh),
              label: const Text('Tentar de novo'),
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.primaryDeep,
                foregroundColor: JalapaoTheme.onPrimary,
              ),
            ),
          ],
        ),
      );
    }
    final catalog = _catalog!;
    final tabs = TabBarView(
      controller: _tabs,
      children: [
        _buildProductList(catalog.ticketProducts),
        _buildMenuItemList(catalog.menuItems),
      ],
    );
    if (!_showDailyRateCard) return tabs;
    return Column(
      children: [
        _DailyRateBanner(
          dailyRateCents: catalog.dailyRateCents,
          onEdit: _editDailyRate,
        ),
        Expanded(child: tabs),
      ],
    );
  }

  Widget _buildProductList(List<ManagedTicketProduct> products) {
    final list = products.isEmpty
        ? const _EmptyCatalog(
            icon: Icons.confirmation_number_outlined,
            title: 'Nenhum produto de entrada',
            subtitle:
                'Cadastre o que o atrativo vende pelo app, por categoria '
                '(ex.: "Inteira adulto R\$ 20", "Meia estudante R\$ 10", '
                '"Isento — criança até 6 anos"). Sem produtos ativos a venda '
                'não é oferecida no controle de fluxo.',
          )
        : _buildProductCards(products);
    if (!widget.naturatinsManaged) return list;
    return Column(
      children: [
        const _NaturatinsNotice(),
        Expanded(child: list),
      ],
    );
  }

  Widget _buildProductCards(List<ManagedTicketProduct> products) {
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
      itemCount: products.length,
      itemBuilder: (context, index) {
        final managed = products[index];
        final p = managed.product;
        final validity = p.validHours != null
            ? 'Validade: ${p.validHours}h após emissão'
            : 'Sem validade explícita';
        final reason = p.isExempt && p.exemptionReason.isNotEmpty
            ? ' (${p.exemptionReason})'
            : '';
        return _CatalogCard(
          active: p.active,
          title: p.name,
          priceLabel: p.priceLabel,
          subtitle: '${p.categoryLabel}$reason · $validity',
          inactiveLabel: 'DESATIVADO — não aparece na cobrança de entrada',
          onEdit: () => _editProduct(managed),
          onToggle: () => _toggleProduct(managed),
          toggleLabel: p.active ? 'Desativar' : 'Reativar',
        );
      },
    );
  }

  Widget _buildMenuItemList(List<ManagedMenuItem> items) {
    if (items.isEmpty) {
      return const _EmptyCatalog(
        icon: Icons.restaurant_menu_outlined,
        title: 'Nenhum item de balcão',
        subtitle:
            'Cadastre o que é vendido no balcão (água, almoço, artesanato). '
            'Os itens aparecem na comanda do operador.',
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
      itemCount: items.length,
      itemBuilder: (context, index) {
        final managed = items[index];
        final item = managed.item;
        return _CatalogCard(
          active: item.isAvailable,
          title: item.name,
          priceLabel: item.priceLabel,
          subtitle:
              item.category +
              (item.description.isNotEmpty ? ' — ${item.description}' : ''),
          inactiveLabel: 'INDISPONÍVEL — some da comanda do operador',
          onEdit: () => _editMenuItem(managed),
          onToggle: () => _toggleMenuItem(managed),
          toggleLabel: item.isAvailable ? 'Indisponibilizar' : 'Disponibilizar',
        );
      },
    );
  }
}

// ── Card de linha do catálogo ──────────────────────────

class _CatalogCard extends StatelessWidget {
  final bool active;
  final String title;
  final String priceLabel;
  final String subtitle;
  final String inactiveLabel;
  final VoidCallback onEdit;
  final VoidCallback onToggle;
  final String toggleLabel;

  const _CatalogCard({
    required this.active,
    required this.title,
    required this.priceLabel,
    required this.subtitle,
    required this.inactiveLabel,
    required this.onEdit,
    required this.onToggle,
    required this.toggleLabel,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: active ? JalapaoTheme.outline : JalapaoTheme.warn,
          width: 1.5,
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: active
                        ? JalapaoTheme.textPrimary
                        : JalapaoTheme.textMuted,
                    decoration: active ? null : TextDecoration.lineThrough,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: JalapaoTheme.textMuted,
                  ),
                ),
                if (!active)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      inactiveLabel,
                      style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: JalapaoTheme.warn,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                priceLabel,
                style: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: JalapaoTheme.primaryDeep,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    icon: const Icon(Icons.edit_outlined),
                    tooltip: 'Editar',
                    onPressed: onEdit,
                  ),
                  IconButton(
                    icon: Icon(
                      active ? Icons.visibility_off : Icons.visibility,
                    ),
                    tooltip: toggleLabel,
                    onPressed: onToggle,
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _EmptyCatalog extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;

  const _EmptyCatalog({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 48, color: JalapaoTheme.textMuted),
            const SizedBox(height: 12),
            Text(
              title,
              style: const TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w700,
                color: JalapaoTheme.textPrimary,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              subtitle,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 13,
                height: 1.4,
                color: JalapaoTheme.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Aviso: área pública Naturatins ─────────────────────

class _NaturatinsNotice extends StatelessWidget {
  const _NaturatinsNotice();

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('catalog_naturatins_notice'),
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: JalapaoTheme.warn, width: 1.5),
      ),
      child: const Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.info_outline, color: JalapaoTheme.warn),
          SizedBox(width: 10),
          Expanded(
            child: Text(
              'Área pública sob gestão Naturatins: o app não presume '
              'bilheteria e NÃO oferece venda de ingresso aqui, mesmo com '
              'modo de pagamento ligado. Produtos cadastrados ficam só '
              'como referência.',
              style: TextStyle(fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}

// ── Formulário: produto de entrada ─────────────────────

class _ProductFormResult {
  final String name;
  final int priceCents;
  final int? validHours;
  final int sortOrder;
  final String category;
  final String exemptionReason;

  const _ProductFormResult({
    required this.name,
    required this.priceCents,
    this.validHours,
    required this.sortOrder,
    required this.category,
    this.exemptionReason = '',
  });
}

class _ProductFormDialog extends StatefulWidget {
  final ManagedTicketProduct? existing;

  const _ProductFormDialog({this.existing});

  @override
  State<_ProductFormDialog> createState() => _ProductFormDialogState();
}

class _ProductFormDialogState extends State<_ProductFormDialog> {
  late final TextEditingController _name = TextEditingController(
    text: widget.existing?.product.name ?? '',
  );
  late final TextEditingController _price = TextEditingController(
    text: widget.existing == null
        ? ''
        : (widget.existing!.product.priceCents / 100)
              .toStringAsFixed(2)
              .replaceAll('.', ','),
  );
  late final TextEditingController _validHours = TextEditingController(
    text: widget.existing?.product.validHours?.toString() ?? '',
  );
  late final TextEditingController _sort = TextEditingController(
    text: '${widget.existing?.product.sortOrder ?? 0}',
  );
  late final TextEditingController _reason = TextEditingController(
    text: widget.existing?.product.exemptionReason ?? '',
  );
  late String _category =
      widget.existing?.product.category ?? TicketCategory.inteira;
  String? _error;

  bool get _isExempt => _category == TicketCategory.isento;

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    _validHours.dispose();
    _sort.dispose();
    _reason.dispose();
    super.dispose();
  }

  void _pickCategory(String category) {
    setState(() {
      _category = category;
      // Isento é sempre R$ 0 — preenche para o gestor não precisar digitar.
      if (_isExempt) _price.text = '0,00';
    });
  }

  void _submit() {
    final price = _isExempt
        ? 0
        : CatalogAdminService.parsePriceToCents(_price.text);
    if (_name.text.trim().isEmpty) {
      setState(() => _error = 'Informe o nome do produto.');
      return;
    }
    if (price == null) {
      setState(() => _error = 'Preço inválido — use formato 12,50.');
      return;
    }
    if (_reason.text.trim().length > 120) {
      setState(() => _error = 'Motivo da isenção: máximo 120 caracteres.');
      return;
    }
    final hoursText = _validHours.text.trim();
    final hours = hoursText.isEmpty ? null : int.tryParse(hoursText);
    if (hoursText.isNotEmpty && (hours == null || hours < 1 || hours > 720)) {
      setState(() => _error = 'Validade deve ser entre 1 e 720 horas.');
      return;
    }
    Navigator.pop(
      context,
      _ProductFormResult(
        name: _name.text,
        priceCents: price,
        validHours: hours,
        sortOrder: int.tryParse(_sort.text.trim()) ?? 0,
        category: _category,
        exemptionReason: _isExempt ? _reason.text.trim() : '',
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isEdit = widget.existing != null;
    return AlertDialog(
      backgroundColor: JalapaoTheme.background,
      title: Text(
        isEdit ? 'Editar produto de entrada' : 'Novo produto de entrada',
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _field(_name, 'Nome (ex.: Entrada adulto)', Icons.label_outline),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  for (final c in TicketCategory.values)
                    ChoiceChip(
                      key: Key('catalog_category_$c'),
                      label: Text(TicketCategory.label(c)),
                      selected: _category == c,
                      onSelected: (_) => _pickCategory(c),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            if (_isExempt)
              _field(
                _reason,
                'Motivo (opcional, ex.: criança até 6 anos, morador)',
                Icons.info_outline,
              )
            else
              _field(
                _price,
                'Preço por pessoa (R\$)',
                Icons.payments_outlined,
                numeric: true,
              ),
            const SizedBox(height: 10),
            _field(
              _validHours,
              'Validade em horas (opcional, 1–720)',
              Icons.timer_outlined,
              numeric: true,
            ),
            const SizedBox(height: 10),
            _field(
              _sort,
              'Ordem de exibição (0 = primeiro)',
              Icons.sort,
              numeric: true,
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(
                  _error!,
                  style: const TextStyle(
                    color: JalapaoTheme.danger,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('CANCELAR'),
        ),
        ElevatedButton(
          onPressed: _submit,
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(110, JalapaoTheme.minTouch),
          ),
          child: const Text('SALVAR'),
        ),
      ],
    );
  }
}

// ── Formulário: item de balcão ─────────────────────────

class _MenuItemFormResult {
  final String category;
  final String name;
  final String description;
  final int priceCents;
  final int sortOrder;

  const _MenuItemFormResult({
    required this.category,
    required this.name,
    required this.description,
    required this.priceCents,
    required this.sortOrder,
  });
}

class _MenuItemFormDialog extends StatefulWidget {
  final ManagedMenuItem? existing;

  const _MenuItemFormDialog({this.existing});

  @override
  State<_MenuItemFormDialog> createState() => _MenuItemFormDialogState();
}

class _MenuItemFormDialogState extends State<_MenuItemFormDialog> {
  static const _categories = [
    'Bebidas',
    'Refeições',
    'Lanches',
    'Artesanato',
    'Outros',
  ];

  late final TextEditingController _name = TextEditingController(
    text: widget.existing?.item.name ?? '',
  );
  late final TextEditingController _description = TextEditingController(
    text: widget.existing?.item.description ?? '',
  );
  late final TextEditingController _price = TextEditingController(
    text: widget.existing == null
        ? ''
        : (widget.existing!.item.priceCents / 100)
              .toStringAsFixed(2)
              .replaceAll('.', ','),
  );
  late final TextEditingController _sort = TextEditingController(
    text: '${widget.existing?.item.sortOrder ?? 0}',
  );
  late String _category = _categories.contains(widget.existing?.item.category)
      ? widget.existing!.item.category
      : _categories.first;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _description.dispose();
    _price.dispose();
    _sort.dispose();
    super.dispose();
  }

  void _submit() {
    final price = CatalogAdminService.parsePriceToCents(_price.text);
    if (_name.text.trim().isEmpty) {
      setState(() => _error = 'Informe o nome do item.');
      return;
    }
    if (price == null || price < 1) {
      setState(() => _error = 'Preço inválido — use formato 12,50.');
      return;
    }
    Navigator.pop(
      context,
      _MenuItemFormResult(
        category: _category,
        name: _name.text,
        description: _description.text,
        priceCents: price,
        sortOrder: int.tryParse(_sort.text.trim()) ?? 0,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isEdit = widget.existing != null;
    return AlertDialog(
      backgroundColor: JalapaoTheme.background,
      title: Text(isEdit ? 'Editar item de balcão' : 'Novo item de balcão'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            DropdownButtonFormField<String>(
              initialValue: _category,
              decoration: const InputDecoration(
                labelText: 'Categoria',
                prefixIcon: Icon(Icons.category_outlined),
              ),
              items: _categories
                  .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                  .toList(),
              onChanged: (v) => setState(() => _category = v ?? _category),
            ),
            const SizedBox(height: 10),
            _field(_name, 'Nome (ex.: Almoço PF)', Icons.label_outline),
            const SizedBox(height: 10),
            _field(_description, 'Descrição (opcional)', Icons.notes),
            const SizedBox(height: 10),
            _field(
              _price,
              'Preço (R\$)',
              Icons.payments_outlined,
              numeric: true,
            ),
            const SizedBox(height: 10),
            _field(
              _sort,
              'Ordem de exibição (0 = primeiro)',
              Icons.sort,
              numeric: true,
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(
                  _error!,
                  style: const TextStyle(
                    color: JalapaoTheme.danger,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('CANCELAR'),
        ),
        ElevatedButton(
          onPressed: _submit,
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(110, JalapaoTheme.minTouch),
          ),
          child: const Text('SALVAR'),
        ),
      ],
    );
  }
}

Widget _field(
  TextEditingController controller,
  String label,
  IconData icon, {
  bool numeric = false,
}) {
  return TextField(
    controller: controller,
    keyboardType: numeric
        ? const TextInputType.numberWithOptions(decimal: true)
        : TextInputType.text,
    inputFormatters: numeric
        ? [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))]
        : null,
    decoration: InputDecoration(labelText: label, prefixIcon: Icon(icon)),
  );
}

class _DailyRateBanner extends StatelessWidget {
  final int? dailyRateCents;
  final VoidCallback onEdit;

  const _DailyRateBanner({required this.dailyRateCents, required this.onEdit});

  @override
  Widget build(BuildContext context) {
    final cents = dailyRateCents ?? 0;
    final formatted = cents > 0
        ? 'R\$ ${(cents / 100).toStringAsFixed(2).replaceAll('.', ',')} / noite'
        : 'Não configurada';
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 12, 12, 4),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: JalapaoTheme.outline),
      ),
      child: Row(
        children: [
          const Icon(Icons.hotel_outlined, color: JalapaoTheme.primaryDeep),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Diária padrão',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                    color: JalapaoTheme.textSync,
                  ),
                ),
                Text(
                  formatted,
                  style: const TextStyle(
                    fontSize: 14,
                    color: JalapaoTheme.textMuted,
                  ),
                ),
              ],
            ),
          ),
          OutlinedButton.icon(
            onPressed: onEdit,
            icon: const Icon(Icons.edit_outlined, size: 18),
            label: const Text('EDITAR DIÁRIA'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, JalapaoTheme.minTouch),
              foregroundColor: JalapaoTheme.primaryDeep,
              side: const BorderSide(color: JalapaoTheme.primaryDeep),
            ),
          ),
        ],
      ),
    );
  }
}

class _DailyRateDialog extends StatefulWidget {
  final int? initialCents;

  const _DailyRateDialog({required this.initialCents});

  @override
  State<_DailyRateDialog> createState() => _DailyRateDialogState();
}

class _DailyRateDialogState extends State<_DailyRateDialog> {
  late final TextEditingController _rate = TextEditingController(
    text: (widget.initialCents ?? 0) > 0
        ? (widget.initialCents! / 100).toStringAsFixed(2).replaceAll('.', ',')
        : '',
  );
  String? _error;

  @override
  void dispose() {
    _rate.dispose();
    super.dispose();
  }

  void _submit() {
    final raw = _rate.text.trim();
    if (raw.isEmpty) {
      Navigator.pop(context, 0);
      return;
    }
    final parsed = CatalogAdminService.parsePriceToCents(raw);
    if (parsed == null) {
      setState(() => _error = 'Valor inválido');
      return;
    }
    Navigator.pop(context, parsed);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: JalapaoTheme.background,
      title: const Text('Diária padrão'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            controller: _rate,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(
              labelText: 'Valor por noite (R\$)',
              helperText: 'Deixe vazio ou 0 para limpar.',
              prefixIcon: Icon(Icons.payments_outlined),
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Text(
                _error!,
                style: const TextStyle(
                  color: JalapaoTheme.danger,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('CANCELAR'),
        ),
        ElevatedButton(
          onPressed: _submit,
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(110, JalapaoTheme.minTouch),
          ),
          child: const Text('SALVAR'),
        ),
      ],
    );
  }
}

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/place_provider.dart';
import 'screen_header.dart';

/// Aviso de sync ligado ao [PlaceProvider] para as telas de contador e de
/// reservas, que antes não mostravam se algo ficou sem subir. Mesmo rótulo
/// do fervedouro: `Sync OK`, `N pend.`, `Offline` ou `Sem locais`. Tocar
/// sincroniza agora.
class PlaceSyncBadge extends StatelessWidget {
  const PlaceSyncBadge({super.key});

  @override
  Widget build(BuildContext context) {
    final pp = context.watch<PlaceProvider>();
    final error = pp.lastSyncError;
    return SyncBadge(
      pending: pp.pendingOutboxCount,
      hasError: error != null,
      noPlaces: pp.approvedPlaces.isEmpty,
      lastSyncAt: pp.lastSyncAt,
      onTap: () {
        HapticFeedback.selectionClick();
        // Devolve o futuro: o badge mostra progresso e resultado (#374).
        return pp.forceSync();
      },
      tooltip: error ?? 'Sincronizar',
    );
  }
}

/// Quem executa uma ação auditável: o gestor logado (com papel) ou o
/// operador identificado pelo tablet. Mesma regra das telas de campo.
library;

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../services/auth_service.dart';

typedef FieldActor = ({String actorId, String actorRole});

FieldActor resolveFieldActor(BuildContext context, String tabletId) {
  final auth = context.read<AuthService>();
  final name = auth.gestorName?.trim() ?? '';
  if (auth.isLoggedIn && name.isNotEmpty) {
    final rawRole = auth.pb.authStore.record?.data['role'] as String?;
    return (
      actorId: name,
      actorRole:
          const {'gestor', 'coordenador', 'admin', 'fiscal'}.contains(rawRole)
          ? rawRole!
          : 'gestor',
    );
  }
  final dev = tabletId.trim().isNotEmpty ? tabletId.trim() : 'tablet-sem-id';
  return (actorId: 'operador:$dev', actorRole: 'operador');
}

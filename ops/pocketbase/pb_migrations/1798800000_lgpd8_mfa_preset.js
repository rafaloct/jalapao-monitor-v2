/// <reference path="../pb_data/types.d.ts" />

// LGPD-8 (ata 2026-12-19, issue #13): MFA obrigatório para `admin`,
// `coordenador` e contas com acesso a pagamento (`gestor`,
// `agente_arrecadador` — RBAC de pagamentos), e para superusers.
// Operador de tablet fica fora (pareamento + token revogável).
//
// O PocketBase 0.40.6 suporta MFA por collection com regra sobre o
// registro (`mfa.rule`): provado em PB efêmero local — operador entra
// direto, coordenador recebe 401 `{ mfaId }`, conclui com OTP por
// e-mail (`request-otp` + `auth-with-otp` com `mfaId` no corpo) e o
// Hub já trata o desafio (login + /api/auth/login/mfa).
//
// Por que esta migration NÃO liga o MFA: o segundo fator é OTP por
// e-mail e exige SMTP configurado no PB (settings) + e-mails reais nas
// contas privilegiadas + fluxo no app do tablet para esses papéis.
// Ligar aqui, no deploy automático das migrations, trancaria
// admin/coordenador/superuser fora antes desses gates (enrollment
// humano/config externa). Esta migration só grava a configuração
// aprovada (regra, durações, tamanho do OTP) preservando `enabled`
// como estiver; a ativação é ato explícito e reversível de
// `ops/pocketbase/ativar-mfa.py` (guard: recusa sem SMTP e com conta
// privilegiada sem e-mail entregável). Runbook:
// docs/security/MFA_RUNBOOK.md. MFA NÃO está ativo só por este merge.
//
// Idempotente e tolerante a collection ausente.

const MFA_RULE_USERS =
  'role = "admin" || role = "coordenador" || ' +
  'role = "gestor" || role = "agente_arrecadador"';
const MFA_DURATION_S = 1800; // janela p/ concluir o 2º fator
const OTP_DURATION_S = 300; // validade do código por e-mail
const OTP_LENGTH = 8;

function preset(app, name, rule) {
  let col;
  try {
    col = app.findCollectionByNameOrId(name);
  } catch (_) {
    return; // collection ainda não existe neste ambiente
  }
  const mfa = col.mfa || {};
  col.mfa = {
    enabled: !!mfa.enabled, // preserva: ativar é gate, não deploy
    rule: rule,
    duration: MFA_DURATION_S,
  };
  const otp = col.otp || {};
  col.otp = {
    enabled: !!otp.enabled, // idem: OTP só liga junto com o MFA
    duration: OTP_DURATION_S,
    length: OTP_LENGTH,
    emailTemplate: otp.emailTemplate,
  };
  app.save(col);
}

function desfazer(app, name) {
  let col;
  try {
    col = app.findCollectionByNameOrId(name);
  } catch (_) {
    return;
  }
  const mfa = col.mfa || {};
  // Se o MFA estiver ativo, limpar a regra o estenderia a TODOS os
  // papéis (inclusive operador .invalid, sem e-mail) — down preserva a
  // regra nesse caso; desativar é pelo ativar-mfa.py --desativar.
  if (!mfa.enabled) {
    col.mfa = { enabled: false, rule: "", duration: 1800 };
    const otp = col.otp || {};
    col.otp = {
      enabled: !!otp.enabled,
      duration: 180,
      length: 8,
      emailTemplate: otp.emailTemplate,
    };
    app.save(col);
  }
}

migrate(
  (app) => {
    preset(app, "users", MFA_RULE_USERS);
    preset(app, "_superusers", ""); // todos os superusers
  },
  (app) => {
    desfazer(app, "users");
    desfazer(app, "_superusers");
  },
);

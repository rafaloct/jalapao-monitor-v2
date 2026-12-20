import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  classifyReply,
  deterministicRecordId,
  extractIntent,
  maskPhone,
  nextWhatsappGroupCode,
  normalizePhone,
  phoneVariants,
  secretMatches,
  validateIntent,
} from '../src/lib/whatsapp-operator';
import {
  type AuditEventInput,
  type BridgeDeps,
  type QueueVisitInput,
  type StoredEvent,
  handleOperatorMessage,
} from '../src/lib/whatsapp-operator-bridge';
import { whatsappBridgeEnv } from '../src/lib/whatsapp-operator-config';

// Dados 100% sintéticos: número fictício, place fictício.
const OPERADOR = '+55 (63) 99999-0001';
const CFG = { accountId: '1', inboxId: '1' };

function chegada(text: string) {
  const r = extractIntent(text);
  assert.ok(r.ok, `esperava extração ok para: ${text}`);
  assert.equal(r.value.intent, 'fila.chegada');
  return (r.value as { fields: { pax: number; adults: number | null; children: number | null; origin: string | null } })
    .fields;
}

test('extrai chegada com total, crianças e origem', () => {
  const f = chegada('chegaram 12 pessoas, 2 crianças, um grupo de Palmas');
  assert.deepEqual(f, { pax: 12, adults: 10, children: 2, origin: 'Palmas' });
});

test('extrai chegada por extenso e por adultos+crianças', () => {
  assert.equal(chegada('chegaram doze pessoas').pax, 12);
  assert.equal(chegada('chegou um grupo de vinte e duas pessoas').pax, 22);
  const f = chegada('chegaram 10 adultos e 3 crianças');
  assert.equal(f.pax, 13);
  assert.equal(f.children, 3);
});

test('chegada sem número pede esclarecimento; acima do teto é recusada', () => {
  assert.deepEqual(extractIntent('chegou um grupo de Palmas'), { ok: false, reason: 'faltou_quantidade' });
  assert.deepEqual(extractIntent('chegaram 200 pessoas'), { ok: false, reason: 'quantidade_fora_do_limite' });
  assert.deepEqual(extractIntent('chegaram 3 pessoas e 5 crianças'), { ok: false, reason: 'criancas_maior_que_total' });
});

test('reconhece as demais intenções do schema fechado', () => {
  const intent = (t: string) => {
    const r = extractIntent(t);
    assert.ok(r.ok);
    return r.value.intent;
  };
  assert.equal(intent('como tá a fila?'), 'consulta.status');
  assert.equal(intent('fecha o caixa'), 'caixa.fechar');
  assert.equal(intent('lança 2 jantares na conta do quarto 3'), 'folio.lancar');
  assert.equal(intent('gera o pix de 150'), 'checkout.cobrar');
  assert.equal(intent('quero falar com um atendente'), 'humano');
  assert.equal(intent('ajuda'), 'ajuda');
  assert.equal(intent('entraram na água'), 'fila.entrou');
  assert.equal(intent('cancela a reserva do quarto 2'), 'reserva.cancelar');
  assert.equal(intent('bla bla bla'), 'desconhecida');
});

test('validateIntent descarta campo fora do schema e intenção desconhecida', () => {
  const r = validateIntent({ intent: 'fila.chegada', fields: { pax: 4, sql: 'DROP', comando: 'rm -rf' } });
  assert.ok(r.ok);
  assert.deepEqual(r.value, { intent: 'fila.chegada', fields: { pax: 4, adults: null, children: null, origin: null } });
  assert.deepEqual(validateIntent({ intent: 'apagar.tudo' }), { ok: true, value: { intent: 'desconhecida', fields: {} } });
  assert.deepEqual(validateIntent({ intent: 'fila.chegada', fields: { pax: '12' } }), {
    ok: false,
    reason: 'faltou_quantidade',
  });
  assert.deepEqual(validateIntent({ intent: 'caixa.fechar', fields: { valor: 999 } }), {
    ok: true,
    value: { intent: 'caixa.fechar', fields: {} },
  });
});

test('sim e não só valem como resposta curta', () => {
  assert.equal(classifyReply('SIM'), 'sim');
  assert.equal(classifyReply('Sim!'), 'sim');
  assert.equal(classifyReply('não'), 'nao');
  assert.equal(classifyReply('sim, mas eram 13'), 'outro');
});

test('telefone: normaliza, gera variante do nono dígito e mascara', () => {
  assert.equal(normalizePhone(OPERADOR), '5563999990001');
  assert.equal(normalizePhone('556399990001@s.whatsapp.net'), '556399990001');
  assert.equal(normalizePhone('123'), null);
  assert.deepEqual(phoneVariants('5563999990001').sort(), ['556399990001', '5563999990001'].sort());
  assert.deepEqual(phoneVariants('556399990001').sort(), ['556399990001', '5563999990001'].sort());
  assert.equal(maskPhone('5563999990001'), '5563*****0001');
});

test('código WhatsApp usa a faixa G-9001 e não colide com tablets', () => {
  assert.equal(nextWhatsappGroupCode([]), 'G-9001');
  assert.equal(nextWhatsappGroupCode(['G-001', 'G-2003', 'G-9004', 'g-9002']), 'G-9005');
});

test('id de registro determinístico tem 15 chars [a-z0-9]', () => {
  const a = deterministicRecordId('visit', 'k1');
  assert.match(a, /^[a-z0-9]{15}$/);
  assert.equal(a, deterministicRecordId('visit', 'k1'));
  assert.notEqual(a, deterministicRecordId('visit', 'k2'));
});

test('segredo do webhook: comparação exige igualdade exata', () => {
  assert.equal(secretMatches('a'.repeat(32), 'a'.repeat(32)), true);
  assert.equal(secretMatches('a'.repeat(31), 'a'.repeat(32)), false);
  assert.equal(secretMatches(null, 'a'.repeat(32)), false);
  assert.equal(secretMatches('', ''), false);
});

test('ponte desligada sem todas as variáveis ou com segredo curto', () => {
  const ok = {
    WHATSAPP_BRIDGE_SECRET: 's'.repeat(40),
    CHATWOOT_URL: 'https://chat.example.invalid',
    CHATWOOT_BOT_TOKEN: 'tok',
    CHATWOOT_ACCOUNT_ID: '1',
    CHATWOOT_INBOX_ID: '1',
  } as unknown as NodeJS.ProcessEnv;
  assert.ok(whatsappBridgeEnv(ok));
  assert.equal(whatsappBridgeEnv({ ...ok, WHATSAPP_BRIDGE_SECRET: 'curto' }), null);
  assert.equal(whatsappBridgeEnv({ ...ok, CHATWOOT_URL: 'http://chat.example.invalid' }), null);
  assert.equal(whatsappBridgeEnv({ ...ok, CHATWOOT_BOT_TOKEN: '' }), null);
});

// ---------------------------------------------------------------------------
// Ponte com dependências falsas

interface Fake {
  deps: BridgeDeps;
  events: AuditEventInput[];
  visits: QueueVisitInput[];
  replies: string[];
  handoffs: string[];
  advance(ms: number): void;
}

function fake(opts: { placeType?: string; failCreate?: boolean } = {}): Fake {
  let clock = new Date('2026-12-20T15:00:00.000Z');
  const events: AuditEventInput[] = [];
  const visits: QueueVisitInput[] = [];
  const replies: string[] = [];
  const handoffs: string[] = [];
  const deps: BridgeDeps = {
    now: () => clock,
    async findLink(phones) {
      return phones.includes('5563999990001')
        ? { userId: 'usr_sintetico', placeId: 'plc_sintetico', role: 'operador' }
        : null;
    },
    async getPlace(id) {
      return id === 'plc_sintetico'
        ? { id, name: 'Fervedouro Sintético', type: opts.placeType ?? 'fervedouro', capacityTotal: 10 }
        : null;
    },
    async recordEvent(e) {
      if (events.some((x) => x.key === e.key)) return 'duplicate';
      events.push(e);
      return 'created';
    },
    async recentEvents(conversationId, sinceIso): Promise<StoredEvent[]> {
      return events
        .filter((e) => e.conversationId === conversationId && e.occurredAt >= sinceIso)
        .slice()
        .reverse()
        .map((e) => ({ key: e.key, kind: e.kind, intent: e.intent, payload: e.payload, occurredAt: e.occurredAt }));
    },
    async todayGroupCodes() {
      return visits.map((v) => v.groupName);
    },
    async createQueueVisit(v) {
      if (opts.failCreate) throw new Error('pb fora');
      if (visits.some((x) => x.id === v.id)) return 'exists';
      visits.push(v);
      return 'created';
    },
    async queueCounts() {
      const pessoas = visits.reduce((s, v) => s + v.paxQty, 0);
      return { fila: { grupos: visits.length, pessoas }, agua: { grupos: 0, pessoas: 0 } };
    },
    async sendReply(_c, text) {
      replies.push(text);
    },
    async handoff(c) {
      handoffs.push(c);
    },
  };
  return {
    deps,
    events,
    visits,
    replies,
    handoffs,
    advance(ms) {
      clock = new Date(clock.getTime() + ms);
    },
  };
}

let seq = 100;
function msg(text: string, o: { id?: number; phone?: string; status?: string; inbox?: number; conv?: number } = {}) {
  return {
    event: 'message_created',
    id: o.id ?? ++seq,
    content: text,
    message_type: 'incoming',
    private: false,
    account: { id: 1 },
    inbox: { id: o.inbox ?? 1 },
    conversation: { id: o.conv ?? 7, status: o.status ?? 'pending' },
    sender: { phone_number: o.phone ?? OPERADOR },
  };
}

test('fluxo chegada: resumo → SIM → grava uma visita na fila e avisa onde aparece', async () => {
  const f = fake();
  const r1 = await handleOperatorMessage(f.deps, CFG, msg('chegaram 12 pessoas, 2 crianças, um grupo de Palmas'));
  assert.deepEqual(r1, { status: 'handled', action: 'proposto' });
  assert.equal(f.visits.length, 0, 'nada grava antes do SIM');
  assert.match(f.replies[0], /12 pessoas \(10 adultos, 2 crianças\), vindos de Palmas na fila do Fervedouro Sintético/);
  assert.match(f.replies[0], /SIM/);

  const r2 = await handleOperatorMessage(f.deps, CFG, msg('sim'));
  assert.equal(r2.status, 'handled');
  assert.equal(f.visits.length, 1);
  assert.equal(f.visits[0].paxQty, 12);
  assert.equal(f.visits[0].groupName, 'G-9001');
  assert.equal(f.visits[0].originCity, 'Palmas');
  assert.match(f.replies[1], /G-9001/);
  assert.match(f.replies[1], /telão/);
  const kinds = f.events.map((e) => e.kind);
  assert.deepEqual(kinds, ['proposto', 'confirmado', 'gravado']);
  assert.ok(f.events.every((e) => e.phoneMasked === '5563*****0001'));
  assert.ok(f.events.every((e) => !JSON.stringify(e).includes('999990001')), 'telefone inteiro nunca vai para a auditoria');
});

test('webhook reentregue não responde nem grava de novo', async () => {
  const f = fake();
  const proposta = msg('chegaram 5 pessoas', { id: 1 });
  await handleOperatorMessage(f.deps, CFG, proposta);
  assert.deepEqual(await handleOperatorMessage(f.deps, CFG, proposta), { status: 'duplicate' });
  const sim = msg('sim', { id: 2 });
  await handleOperatorMessage(f.deps, CFG, sim);
  assert.deepEqual(await handleOperatorMessage(f.deps, CFG, sim), { status: 'duplicate' });
  assert.equal(f.visits.length, 1);
  assert.equal(f.replies.length, 2);
});

test('SIM repetido depois de gravado não duplica a visita', async () => {
  const f = fake();
  await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas'));
  await handleOperatorMessage(f.deps, CFG, msg('sim'));
  const r = await handleOperatorMessage(f.deps, CFG, msg('sim'));
  assert.deepEqual(r, { status: 'handled', action: 'esclarecimento' });
  assert.equal(f.visits.length, 1);
  assert.match(f.replies.at(-1)!, /Não há nada esperando confirmação/);
});

test('dois SIM concorrentes para a mesma proposta criam um único registro', async () => {
  const f = fake();
  await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas'));
  const [a, b] = await Promise.all([
    handleOperatorMessage(f.deps, CFG, msg('sim')),
    handleOperatorMessage(f.deps, CFG, msg('sim')),
  ]);
  assert.equal(f.visits.length, 1);
  assert.ok([a, b].some((r) => r.status === 'handled'));
});

test('NÃO descarta a proposta sem gravar', async () => {
  const f = fake();
  await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas'));
  assert.deepEqual(await handleOperatorMessage(f.deps, CFG, msg('não')), { status: 'handled', action: 'recusado' });
  await handleOperatorMessage(f.deps, CFG, msg('sim'));
  assert.equal(f.visits.length, 0);
});

test('proposta expira depois de 15 minutos', async () => {
  const f = fake();
  await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas'));
  f.advance(16 * 60 * 1000);
  await handleOperatorMessage(f.deps, CFG, msg('sim'));
  assert.equal(f.visits.length, 0);
});

test('número desconhecido não grava nem responde', async () => {
  const f = fake();
  const r = await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas', { phone: '+55 63 98888-7777' }));
  assert.deepEqual(r, { status: 'ignored', reason: 'numero_desconhecido' });
  assert.equal(f.events.length + f.replies.length + f.visits.length, 0);
});

test('número sem o nono dígito ainda identifica o operador', async () => {
  const f = fake();
  const r = await handleOperatorMessage(f.deps, CFG, msg('ajuda', { phone: '556399990001' }));
  assert.deepEqual(r, { status: 'handled', action: 'ajuda' });
});

test('conversa com humano, outra inbox, nota privada e saída são ignoradas', async () => {
  const f = fake();
  assert.equal((await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas', { status: 'open' }))).status, 'ignored');
  assert.equal((await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas', { inbox: 9 }))).status, 'ignored');
  assert.equal(
    (await handleOperatorMessage(f.deps, CFG, { ...msg('chegaram 5 pessoas'), private: true })).status,
    'ignored',
  );
  assert.equal(
    (await handleOperatorMessage(f.deps, CFG, { ...msg('chegaram 5 pessoas'), message_type: 'outgoing' })).status,
    'ignored',
  );
  assert.equal(f.events.length + f.replies.length, 0);
});

test('"atendente" passa a conversa para a equipe', async () => {
  const f = fake();
  const r = await handleOperatorMessage(f.deps, CFG, msg('quero falar com um atendente'));
  assert.deepEqual(r, { status: 'handled', action: 'humano' });
  assert.deepEqual(f.handoffs, ['7']);
});

test('três mensagens sem sentido seguidas viram fallback humano', async () => {
  const f = fake();
  await handleOperatorMessage(f.deps, CFG, msg('bla bla'));
  await handleOperatorMessage(f.deps, CFG, msg('xyz'));
  const r = await handleOperatorMessage(f.deps, CFG, msg('???? asdf'));
  assert.deepEqual(r, { status: 'handled', action: 'humano' });
  assert.equal(f.handoffs.length, 1);
});

test('consulta da fila é leitura pura, sem confirmação', async () => {
  const f = fake();
  await handleOperatorMessage(f.deps, CFG, msg('chegaram 4 pessoas'));
  await handleOperatorMessage(f.deps, CFG, msg('sim'));
  const r = await handleOperatorMessage(f.deps, CFG, msg('como tá a fila?'));
  assert.deepEqual(r, { status: 'handled', action: 'leitura' });
  assert.match(f.replies.at(-1)!, /fila com 1 grupo \(4 pessoas\)/);
});

test('dinheiro e intenções ainda sem escrita nunca gravam', async () => {
  const f = fake();
  for (const t of ['fecha o caixa', 'gera o pix de 150', 'lança 2 jantares na conta do quarto 3']) {
    const r = await handleOperatorMessage(f.deps, CFG, msg(t));
    assert.deepEqual(r, { status: 'handled', action: 'nao_habilitado' });
    await handleOperatorMessage(f.deps, CFG, msg('sim'));
  }
  assert.equal(f.visits.length, 0);
  assert.ok(f.replies.some((x) => /app do tablet/.test(x)));
});

test('falha ao gravar responde que nada foi gravado e registra erro', async () => {
  const f = fake({ failCreate: true });
  await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas'));
  const r = await handleOperatorMessage(f.deps, CFG, msg('sim'));
  assert.deepEqual(r, { status: 'handled', action: 'erro' });
  assert.match(f.replies.at(-1)!, /Nada foi gravado/);
  assert.equal(f.events.at(-1)!.kind, 'erro');
});

test('fila por WhatsApp só para fervedouro', async () => {
  const f = fake({ placeType: 'cachoeira' });
  const r = await handleOperatorMessage(f.deps, CFG, msg('chegaram 5 pessoas'));
  assert.deepEqual(r, { status: 'handled', action: 'nao_habilitado' });
  assert.equal(f.visits.length, 0);
});

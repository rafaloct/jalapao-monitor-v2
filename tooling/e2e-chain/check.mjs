// Retrato do PocketBase LOCAL de teste, para conferir cada passo da matriz
// (docs/operations/E2E_CHAIN.md §6) depois que o tablet sincroniza.
// Somente leitura e somente loopback.
//
//   node tooling/e2e-chain/check.mjs            # resumo por atrativo
//   node tooling/e2e-chain/check.mjs registros  # cada registro, horário em BRT
//   node tooling/e2e-chain/check.mjs eventos    # ajustes manuais (auditoria)
//   node tooling/e2e-chain/check.mjs json       # resumo em JSON (para scripts)

const URL_PB = process.env.E2E_PB_URL || 'http://127.0.0.1:8090';
const host = new URL(URL_PB).hostname;
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
  console.error(`[check] RECUSADO: ${URL_PB} não é loopback.`);
  process.exit(3);
}
const modo = process.argv[2] || 'resumo';

async function all(collection, sort = 'created') {
  const out = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${URL_PB}/api/collections/${collection}/records?perPage=200&page=${page}&sort=${sort}`);
    if (!res.ok) throw new Error(`${collection}: HTTP ${res.status}`);
    const body = await res.json();
    out.push(...body.items);
    if (page >= body.totalPages) return out;
  }
}

/** "13/12 09:41" em BRT (UTC-3 fixo, docs/TIMEZONE_POLICY.md). */
function brt(pb) {
  if (!pb) return '—';
  const ms = Date.parse(String(pb).replace(' ', 'T'));
  if (!Number.isFinite(ms)) return '?';
  const fmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  return fmt.format(new Date(ms)).replace(',', '');
}

const [places, visits, placeVisits, reservations, events] = await Promise.all([
  all('places', 'name'),
  all('visits'),
  all('place_visits'),
  all('reservations'),
  all('manual_adjustment_events', 'occurred_at'),
]);

const sum = (rows) => rows.reduce((s, r) => s + (Number(r.pax_qty) || 0), 0);

function resumoDe(p) {
  const leg = visits.filter((v) => v.atrativo === p.name);
  const pv = placeVisits.filter((v) => v.place_id === p.id);
  const rs = reservations.filter((r) => r.place_id === p.id);
  const by = (rows, st) => rows.filter((r) => r.status === st);
  return {
    id: p.id,
    nome: p.name,
    tipo: p.type,
    capacidade: p.capacity_total,
    fila: { grupos: by(leg, 'fila').length, pax: sum(by(leg, 'fila')) },
    agua: { grupos: by(leg, 'agua').length, pax: sum(by(leg, 'agua')) },
    concluido: by(leg, 'concluido').length,
    removido: by(leg, 'removido').length,
    visiting: { grupos: by(pv, 'visiting').length, pax: sum(by(pv, 'visiting')) },
    exited: by(pv, 'exited').length,
    reserva: by(rs, 'reserva').length,
    no_local: { grupos: by(rs, 'no_local').length, pax: sum(by(rs, 'no_local')) },
    concluida: by(rs, 'concluida').length,
    cancelada: by(rs, 'cancelada').length,
    ajustes: events.filter((e) => e.place_id === p.id || e.place_name === p.name).length,
  };
}

if (modo === 'json') {
  console.log(JSON.stringify(places.map(resumoDe), null, 2));
} else if (modo === 'eventos') {
  for (const e of events) {
    console.log(`${brt(e.occurred_at)}  ${e.adjustment_type.padEnd(18)} ${e.place_name}  alvo=${e.target_group_code || e.target_visit_id || '—'}  ${e.previous_value ?? ''}→${e.new_value ?? ''}  ${e.reason_category}  por ${e.actor_role}/${e.device_id}`);
    console.log(`      motivo: ${e.reason}`);
  }
  if (!events.length) console.log('(nenhum ajuste manual)');
} else if (modo === 'registros') {
  for (const v of visits) {
    console.log(`visits        ${v.atrativo.padEnd(24)} ${String(v.group_name || v.id).padEnd(8)} ${v.status.padEnd(9)} pax=${v.pax_qty}  chegada ${brt(v.arrival_time)}  entrada ${brt(v.entry_time)}  saída ${brt(v.exit_time)}  tablet=${v.tablet_id}`);
  }
  const nome = Object.fromEntries(places.map((p) => [p.id, p.name]));
  for (const v of placeVisits) {
    console.log(`place_visits  ${(nome[v.place_id] || v.place_id).padEnd(24)} ${String(v.group_name || v.id).padEnd(8)} ${v.status.padEnd(9)} pax=${v.pax_qty}  chegada ${brt(v.arrival_time)}  saída ${brt(v.exit_time)}  tablet=${v.tablet_id}`);
  }
  for (const r of reservations) {
    console.log(`reservations  ${(nome[r.place_id] || r.place_id).padEnd(24)} ${r.status.padEnd(9)} pax=${r.pax_qty}  agendada ${brt(r.scheduled_time)}  check-in ${brt(r.arrival_time)}  check-out ${brt(r.exit_time)}${r.is_estimated ? ' (estimado)' : ''}`);
  }
} else {
  console.log(`PB ${URL_PB} — ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date())} BRT`);
  for (const r of places.map(resumoDe)) {
    const partes = [];
    if (r.tipo === 'fervedouro') partes.push(`fila ${r.fila.grupos}g/${r.fila.pax}p`, `água ${r.agua.grupos}g/${r.agua.pax}p`, `concluído ${r.concluido}`, `removido ${r.removido}`);
    if (r.visiting.grupos || r.exited || !['fervedouro', 'pousada', 'restaurante'].includes(r.tipo)) partes.push(`no local ${r.visiting.pax}/${r.capacidade}`, `saídas ${r.exited}`);
    if (['pousada', 'restaurante'].includes(r.tipo)) partes.push(`reserva ${r.reserva}`, `no_local ${r.no_local.grupos}g/${r.no_local.pax}p`, `concluída ${r.concluida}`, `cancelada ${r.cancelada}`);
    if (r.ajustes) partes.push(`ajustes ${r.ajustes}`);
    console.log(`  ${r.nome.padEnd(24)} ${partes.join(' · ')}`);
  }
}

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { PlaceVisit, PlaceWithStats } from '../src/lib/types';
import {
  PUBLIC_ATTRACTION_TYPES,
  attractionFacets,
  attractionSlug,
  buildAttractionIndex,
  buildHospitalityIndex,
  buildSituationMap,
  computeSituation,
  hasMeasurementToday,
  lastActivityByPlace,
  isOutsideOperatingHours,
  isSyntheticPlace,
  matchesSearchQuery,
  operatingTimeRanges,
  filterAttractionCards,
  findPublicAttraction,
  isPublicAttraction,
  mapLinkFor,
  parseAtrativosTab,
  parseIndexFilters,
  pickAttractionVisual,
  placeCopyFor,
  allPlaceCopyIds,
  queueByPlace,
  isStaleQueued,
  QUEUE_STALE_MIN,
  responsibleVisitTips,
  visitWindowFor,
} from '../src/lib/public-attractions';
import { localizedMetaDescription } from '../src/lib/place-content';
import { projectHospitalityMarkers, projectMapMarkers } from '../src/lib/map-projection';
import media from '../src/data/place-media.json';

// Ids reais do pacote de mídia (place-media.json / place-municipio.json).
const ID_CEICA = 'gc8g1v2cvo6kj82'; // Fervedouro do Ceiça — Mateiros, tem copy
const ID_VELHA = 'szmnj01fymt9rxn'; // Cachoeira da Velha — Mateiros

function makePlace(o: Partial<PlaceWithStats> = {}): PlaceWithStats {
  const capacity = o.capacity_total ?? 10;
  const occ = o.currentOccupancy ?? 0;
  return {
    id: o.id ?? 'plc_x',
    name: o.name ?? 'Fervedouro do Ceiça',
    type: o.type ?? 'fervedouro',
    latitude: o.latitude ?? -10.545,
    longitude: o.longitude ?? -46.421,
    capacity_total: capacity,
    owner_name: o.owner_name ?? '',
    contact_phone: o.contact_phone ?? '',
    status: o.status ?? 'active',
    description: o.description ?? '',
    operating_hours: o.operating_hours ?? '',
    image: o.image ?? null,
    created_at_v2: '',
    approved_at: '',
    community_approval_status: o.community_approval_status,
    community_approved_at: o.community_approved_at,
    requires_community_approval: o.requires_community_approval,
    public_layer_visibility: o.public_layer_visibility,
    community_association_id: o.community_association_id,
    currentOccupancy: occ,
    peopleOnSite: occ,
    occupancyRatio: o.occupancyRatio ?? (capacity > 0 ? occ / capacity : 0),
    todayPax: o.todayPax ?? 0,
    todayVisitsCount: o.todayVisitsCount ?? 0,
    avgDurationMinutes: null,
    avgDurationSamples: 0,
    dailyTurnover: 0,
    capacityLevel: o.capacityLevel ?? 'ok',
    capacityDaily: o.capacityDaily ?? null,
    dailyQuotaRatio: o.dailyQuotaRatio ?? null,
    capacityShifts: [],
    capacitySourceNorm: null,
    capacityStatus: 'cadastro_local',
    managingAuthority: o.managingAuthority ?? null,
    communityApprovalStatus: o.communityApprovalStatus ?? 'not_required',
    capacityVersion: null,
    maxPaxPerGuide: null,
  };
}

function visit(placeId: string, status: PlaceVisit['status'], pax: number): PlaceVisit {
  return {
    id: `v_${Math.random()}`,
    place_id: placeId,
    pax_qty: pax,
    arrival_time: '2026-12-12 13:00:00.000Z',
    exit_time: null,
    status,
    tablet_id: 't',
    notes: null,
  };
}

describe('governança pública (CLPI) — quem ganha página', () => {
  it('aceita só tipos de visita; pousada, restaurante, loja e barreira ficam fora', () => {
    for (const t of PUBLIC_ATTRACTION_TYPES) {
      if (t === 'praia_fluvial') continue; // exige CLPI — testado abaixo
      assert.equal(isPublicAttraction(makePlace({ type: t, name: `Local ${t}` })), true, t);
    }
    for (const t of ['pousada', 'restaurante', 'loja', 'barreira_controle'] as const) {
      assert.equal(isPublicAttraction(makePlace({ type: t, name: `Local ${t}` })), false, t);
    }
  });

  it('aprovação comunitária pending/rejected nunca publica', () => {
    assert.equal(
      isPublicAttraction(makePlace({ type: 'atrativo_cultural', name: 'Memorial X', community_approval_status: 'pending' })),
      false,
    );
    assert.equal(
      isPublicAttraction(makePlace({ name: 'Fervedouro Y', community_approval_status: 'rejected' })),
      false,
    );
    assert.equal(
      isPublicAttraction(makePlace({ name: 'Fervedouro Z', requires_community_approval: true })),
      false,
    );
  });

  it('território comunitário pelo nome e praia fluvial sem aprovação ficam fora', () => {
    assert.equal(isPublicAttraction(makePlace({ name: 'Fervedouro e Prainha Mumbuca' })), false);
    assert.equal(isPublicAttraction(makePlace({ type: 'praia_fluvial', name: 'Prainha do Caju' })), false);
    assert.equal(
      isPublicAttraction(
        makePlace({ type: 'praia_fluvial', name: 'Prainha do Caju', community_approval_status: 'approved' }),
      ),
      true,
    );
  });

  it('visibilidade restrita ou residência privada bloqueia mesmo com aprovação', () => {
    for (const vis of ['restricted_community', 'blocked_private_residence'] as const) {
      assert.equal(
        isPublicAttraction(makePlace({ community_approval_status: 'approved', public_layer_visibility: vis })),
        false,
      );
    }
  });

  it('status diferente de active não publica', () => {
    assert.equal(isPublicAttraction(makePlace({ status: 'approved' })), false);
  });

  it('índice e busca por id aplicam o mesmo filtro', () => {
    const ok = makePlace({ id: ID_CEICA, name: 'Fervedouro do Ceiça' });
    const blocked = makePlace({ id: 'blk', name: 'Comunidade Quilombola Rio Novo', type: 'atrativo_cultural', community_approval_status: 'pending' });
    const hotel = makePlace({ id: 'htl', name: 'Pousada Qualquer', type: 'pousada' });
    const idx = buildAttractionIndex([ok, blocked, hotel]);
    assert.deepEqual(idx.map((c) => c.id), [ID_CEICA]);
    assert.equal(findPublicAttraction([ok, blocked], 'blk'), null);
    assert.equal(findPublicAttraction([ok, blocked], 'nao-existe'), null);
    assert.equal(findPublicAttraction([ok, blocked], ID_CEICA)?.id, ID_CEICA);
    assert.deepEqual(Object.keys(buildSituationMap([ok, blocked, hotel])), [ID_CEICA]);
  });
});

describe('situação agora', () => {
  it('sem registro no dia → "Sem registro recente" (nunca "Livre" inventado)', () => {
    const s = computeSituation(makePlace());
    assert.equal(s.level, 'sem_registro');
  });

  it('sem medição hoje → zeros escondidos; com movimento hoje → números valem (#268)', () => {
    // Nenhum registro no dia: ocupação/fila zeradas não são medida de vazio.
    assert.equal(hasMeasurementToday(computeSituation(makePlace())), false);
    // Fechado sem nenhum movimento hoje: também sem número para mostrar.
    const noite = Date.parse('2026-12-12T23:00:00Z'); // 20:00 BRT
    assert.equal(
      hasMeasurementToday(
        computeSituation(makePlace({ operating_hours: '08:00-17:00' }), undefined, {
          lastMs: undefined,
          nowMs: noite,
        }),
      ),
      false,
    );
    // Houve movimento hoje e agora está vazio: o zero é medido, aparece.
    const agora = Date.parse('2026-12-12T15:00:00Z'); // 12:00 BRT
    assert.equal(
      hasMeasurementToday(
        computeSituation(makePlace({ todayVisitsCount: 3 }), undefined, {
          lastMs: agora - 20 * 60000,
          nowMs: agora,
        }),
      ),
      true,
    );
    // Gente contada agora (mesmo vinda de ontem) ou fila: número real.
    assert.equal(hasMeasurementToday(computeSituation(makePlace({ currentOccupancy: 2 }))), true);
    assert.equal(
      hasMeasurementToday(computeSituation(makePlace(), { groups: 1, pax: 4 })),
      true,
    );
  });

  it('com registros e pouca gente → Livre', () => {
    const s = computeSituation(makePlace({ currentOccupancy: 2, todayVisitsCount: 3 }));
    assert.equal(s.level, 'livre');
    assert.equal(s.label, 'Livre');
    assert.equal(s.limit, 10);
  });

  it('registro hoje mas nada recente e ninguém no local → sem registro, não Livre', () => {
    const now = Date.parse('2026-12-13T00:13:00Z'); // 21:13 BRT
    const place = makePlace({ currentOccupancy: 0, todayVisitsCount: 2 });
    const manha = Date.parse('2026-12-12T12:00:00Z'); // 09:00 BRT
    assert.equal(computeSituation(place, undefined, { lastMs: manha, nowMs: now }).level, 'sem_registro');
    const recente = now - 30 * 60000;
    assert.equal(computeSituation(place, undefined, { lastMs: recente, nowMs: now }).level, 'livre');
  });

  it('último movimento por atrativo considera chegada, entrada e saída', () => {
    const last = lastActivityByPlace([
      { id: 'a', place_id: 'p', pax_qty: 2, arrival_time: '2026-12-12 12:00:00.000Z', exit_time: '2026-12-12 13:30:00.000Z', status: 'exited', tablet_id: 't', notes: null },
      { id: 'b', place_id: 'p', pax_qty: 2, arrival_time: '2026-12-12 12:30:00.000Z', entry_time: '2026-12-12 12:40:00.000Z', exit_time: null, status: 'visiting', tablet_id: 't', notes: null },
    ]);
    assert.equal(last.get('p'), Date.parse('2026-12-12T13:30:00Z'));
  });

  it('situação publica o último registro e não o horário da consulta', () => {
    const now = Date.parse('2026-12-13T00:13:00Z'); // 21:13 BRT
    const s = computeSituation(
      makePlace({ currentOccupancy: 2, todayVisitsCount: 1, operating_hours: '08:00-22:00' }),
      undefined,
      { lastMs: Date.parse('2026-12-12T23:40:00Z'), nowMs: now },
    );
    assert.equal(s.lastActivityAt, '2026-12-12T23:40:00.000Z');
    assert.equal(s.level, 'livre');
  });

  it('fora do horário e sem ninguém → Fechado agora', () => {
    const now = Date.parse('2026-12-12T21:00:00Z'); // 18:00 BRT
    const s = computeSituation(
      makePlace({ todayVisitsCount: 4, operating_hours: '08:00-17:00' }),
      undefined,
      { lastMs: Date.parse('2026-12-12T19:00:00Z'), nowMs: now },
    );
    assert.equal(s.level, 'fechado');
    assert.equal(s.label, 'Fechado agora');
  });

  it('fora do horário com gente, fila ou movimento recente não diz Fechado', () => {
    const now = Date.parse('2026-12-12T20:20:00Z'); // 17:20 BRT
    const hours = { operating_hours: '08:00-17:00' };
    const old = { lastMs: Date.parse('2026-12-12T17:00:00Z'), nowMs: now };
    // 8 na água e 2 grupos na fila às 17h20: o monitor manda, não o cadastro.
    assert.equal(
      computeSituation(makePlace({ ...hours, currentOccupancy: 8, todayVisitsCount: 9 }), { groups: 2, pax: 6 }, old).level,
      'movimentado',
    );
    assert.equal(
      computeSituation(makePlace({ ...hours, todayVisitsCount: 9 }), { groups: 1, pax: 3 }, old).level,
      'movimentado',
    );
    const recente = { lastMs: now - 20 * 60000, nowMs: now };
    assert.equal(computeSituation(makePlace({ ...hours, todayVisitsCount: 9 }), undefined, recente).level, 'livre');
  });

  it('reconhece horário cadastrado em BRT e marca o local fechado fora dele', () => {
    assert.deepEqual(operatingTimeRanges('08:00-12:00; 14:00 às 18:30'), [
      [480, 720],
      [840, 1110],
    ]);
    assert.equal(isOutsideOperatingHours('08:00-18:00', Date.parse('2026-12-13T00:13:00Z')), true);
    assert.equal(isOutsideOperatingHours('08:00-22:00', Date.parse('2026-12-13T00:13:00Z')), false);
  });

  it('horário com trecho não reconhecido vira desconhecido, nunca expediente menor', () => {
    assert.deepEqual(operatingTimeRanges('08:00-12:00; tarde sob consulta'), []);
    assert.deepEqual(operatingTimeRanges('Diariamente, 8h às 17h'), []);
    assert.deepEqual(operatingTimeRanges(''), []);
    assert.deepEqual(operatingTimeRanges(undefined), []);
    // 15h BRT: com o trecho da tarde ilegível, não pode dizer fechado.
    assert.equal(isOutsideOperatingHours('08:00-12:00; tarde sob consulta', Date.parse('2026-12-12T18:00:00Z')), false);
  });

  it('metade do limite ou fila → Movimentado', () => {
    assert.equal(computeSituation(makePlace({ currentOccupancy: 5, todayVisitsCount: 3 })).level, 'movimentado');
    assert.equal(
      computeSituation(makePlace({ currentOccupancy: 1, todayVisitsCount: 3 }), { groups: 1, pax: 4 }).level,
      'movimentado',
    );
  });

  it('no limite ou cota diária esgotada → Lotado', () => {
    assert.equal(computeSituation(makePlace({ currentOccupancy: 10, todayVisitsCount: 5 })).level, 'lotado');
    const q = computeSituation(makePlace({ currentOccupancy: 0, todayVisitsCount: 50, dailyQuotaRatio: 1 }));
    assert.equal(q.level, 'lotado');
    assert.equal(q.dailyQuotaReached, true);
  });

  it('sem limite vigente: limit null e sem divisão por zero', () => {
    const s = computeSituation(makePlace({ capacity_total: 0, currentOccupancy: 3, todayVisitsCount: 2 }));
    assert.equal(s.limit, null);
    assert.equal(s.level, 'livre');
  });

  it('fila agregada soma só status queued', () => {
    const q = queueByPlace([visit('a', 'queued', 3), visit('a', 'queued', 2), visit('a', 'visiting', 9), visit('b', 'exited', 1)]);
    assert.deepEqual(q.get('a'), { groups: 2, pax: 5 });
    assert.equal(q.has('b'), false);
  });

  it('o índice usa a fila do atrativo', () => {
    const [card] = buildAttractionIndex(
      [makePlace({ id: ID_CEICA, todayVisitsCount: 1, currentOccupancy: 1 })],
      [visit(ID_CEICA, 'queued', 4)],
      Date.parse('2026-12-12T13:30:00.000Z'),
    );
    assert.equal(card.situation.queueGroups, 1);
    assert.equal(card.situation.queuePax, 4);
    assert.equal(card.situation.level, 'movimentado');
  });

  it('grupo na fila há mais de 3 h é registro esquecido: fora da fila pública', () => {
    // visit() chega às 13:00Z; às 16:01Z já passou de QUEUE_STALE_MIN.
    const stale = Date.parse('2026-12-12T16:01:00.000Z');
    const fresh = Date.parse('2026-12-12T15:59:00.000Z');
    const visits = [visit('a', 'queued', 4)];
    assert.equal(isStaleQueued(visits[0], stale), true);
    assert.equal(isStaleQueued(visits[0], fresh), false);
    assert.equal(queueByPlace(visits, stale).has('a'), false);
    assert.deepEqual(queueByPlace(visits, fresh).get('a'), { groups: 1, pax: 4 });
    assert.equal(QUEUE_STALE_MIN, 180);
  });

  it('fila só de grupos esquecidos não deixa o atrativo "Movimentado" (Ceiça 13/12)', () => {
    const place = makePlace({ id: ID_CEICA, todayVisitsCount: 2, currentOccupancy: 0 });
    const visits = [visit(ID_CEICA, 'queued', 4), visit(ID_CEICA, 'queued', 4)];
    const nowMs = Date.parse('2026-12-12T18:00:00.000Z');
    const map = buildSituationMap([place], visits, nowMs);
    assert.equal(map[ID_CEICA].queueGroups, 0);
    assert.equal(map[ID_CEICA].level, 'sem_registro');
    const [card] = buildAttractionIndex([place], visits, nowMs);
    assert.equal(card.situation.level, map[ID_CEICA].level);
  });
});

describe('foto, ícone ou gradiente', () => {
  it('foto do PocketBase quando há image, com crédito do pacote', () => {
    const v = pickAttractionVisual({ id: ID_CEICA, image: 'foto abc.jpg' }, '600x400');
    assert.equal(v.kind, 'photo');
    if (v.kind === 'photo') {
      assert.match(v.url, /\/api\/files\/places\/gc8g1v2cvo6kj82\/foto%20abc\.jpg\?thumb=600x400$/);
      assert.equal(v.credit, 'Amanda Santiago');
    }
  });

  it('sem foto → ícone do pacote; sem ícone → gradiente', () => {
    assert.deepEqual(pickAttractionVisual({ id: ID_CEICA, image: null }), {
      kind: 'icon',
      url: `/atrativos/${ID_CEICA}.svg`,
    });
    assert.deepEqual(pickAttractionVisual({ id: 'sem-midia' }), { kind: 'gradient' });
  });
});

describe('filtros do índice', () => {
  const places = [
    makePlace({ id: ID_CEICA, name: 'Fervedouro do Ceiça' }),
    makePlace({ id: ID_VELHA, name: 'Cachoeira da Velha', type: 'cachoeira' }),
    makePlace({ id: 'qi3zb55eggmrd86', name: 'Cachoeira da Fumaça', type: 'cachoeira' }),
  ];
  const cards = buildAttractionIndex(places);

  it('títulos do pacote e ordem alfabética', () => {
    assert.deepEqual(cards.map((c) => c.title), [
      'Cachoeira da Fumaça',
      'Cachoeira da Velha',
      'Fervedouro do Ceiça',
    ]);
    assert.equal(cards[0].municipio, 'Ponte Alta do Tocantins');
  });

  it('facetas por tipo e município', () => {
    const f = attractionFacets(cards);
    assert.deepEqual(f.tipos.map((t) => [t.value, t.count]), [['fervedouro', 1], ['cachoeira', 2]]);
    assert.deepEqual(f.municipios.map((m) => [m.value, m.count]), [['Mateiros', 2], ['Ponte Alta do Tocantins', 1]]);
  });

  it('parse ignora valores desconhecidos (pousada, município fora da lista)', () => {
    const known = ['Mateiros'];
    assert.deepEqual(parseIndexFilters({ tipo: 'pousada', municipio: 'Palmas' }, known), { tipo: null, municipio: null });
    assert.deepEqual(parseIndexFilters({ tipo: ['cachoeira'], municipio: 'Mateiros' }, known), {
      tipo: 'cachoeira',
      municipio: 'Mateiros',
    });
  });

  it('aplica tipo e município juntos', () => {
    assert.deepEqual(
      filterAttractionCards(cards, { tipo: 'cachoeira', municipio: 'Mateiros' }).map((c) => c.id),
      [ID_VELHA],
    );
    assert.equal(filterAttractionCards(cards, { tipo: null, municipio: null }).length, 3);
  });
});

describe('página do atrativo', () => {
  it('link exato no mapa só para atrativo da lista curada do mapa público', () => {
    const exact = mapLinkFor({ id: ID_VELHA, name: 'Cachoeira da Velha', latitude: -10.27, longitude: -46.88 });
    assert.equal(exact.exact, true);
    assert.match(exact.url, /query=-10\.27,-46\.88$/);
    const search = mapLinkFor({ id: '19horztrnlnuybn', name: 'Fervedouro Recanto do Salto', latitude: -10.5, longitude: -46.4 });
    assert.equal(search.exact, false);
    assert.doesNotMatch(search.url, /-10\.5/);
    assert.match(search.url, /Mateiros/);
  });

  it('melhor horário vem da tabela de clusters', () => {
    assert.equal(visitWindowFor('Dunas do Jalapão')?.hint, 'sunset');
    assert.equal(visitWindowFor('Lugar sem cluster'), null);
  });

  it('regras de visita: fervedouro pede sem protetor/repelente; todas pedem levar o lixo', () => {
    const f = responsibleVisitTips('fervedouro');
    assert.ok(f.some((t) => /protetor solar/.test(t)));
    for (const t of PUBLIC_ATTRACTION_TYPES) {
      assert.ok(responsibleVisitTips(t).some((x) => /lixo/.test(x)), t);
    }
    assert.ok(!responsibleVisitTips('atrativo_cultural').some((t) => /fervedouro/.test(t)));
  });

  it('meta description cita tipo e município', () => {
    const d = localizedMetaDescription({ id: ID_CEICA, type: 'fervedouro' }, 'pt');
    assert.match(d, /Fervedouro em Mateiros/);
    assert.ok(d.length <= 300);
  });
});

describe('aba de hospedagem e gastronomia (#234 etapa 2)', () => {
  it('pousada e restaurante publicáveis entram só na aba de hospedagem', () => {
    const places = [
      makePlace({ id: 'p1', name: 'Pousada A', type: 'pousada' }),
      makePlace({ id: 'r1', name: 'Restaurante B', type: 'restaurante' }),
      makePlace({ id: 'c1', name: 'Cachoeira C', type: 'cachoeira' }),
    ];
    assert.deepEqual(buildHospitalityIndex(places).map((h) => h.id).sort(), ['p1', 'r1']);
    assert.deepEqual(buildAttractionIndex(places).map((c) => c.id), ['c1']);
  });

  it('governança CLPI e status inativo continuam barrando hospedagem', () => {
    const places = [
      makePlace({
        id: 'p2',
        name: 'Pousada pendente',
        type: 'pousada',
        requires_community_approval: true,
        community_approval_status: 'pending',
      }),
      makePlace({ id: 'r2', name: 'Restaurante inativo', type: 'restaurante', status: 'archived' }),
    ];
    assert.deepEqual(buildHospitalityIndex(places), []);
  });

  it('?aba=hospedagem seleciona a aba e mantém pousada/restaurante fora de /atrativos', () => {
    assert.equal(parseAtrativosTab('hospedagem'), 'hospedagem');
    assert.equal(parseAtrativosTab(['hospedagem', 'atrativos']), 'hospedagem');
    assert.equal(parseAtrativosTab('qualquer'), 'atrativos');
    assert.equal(parseAtrativosTab(undefined), 'atrativos');
    const places = [makePlace({ id: 'p3', name: 'Pousada Serra', type: 'pousada' })];
    const hospitality = buildHospitalityIndex(places);
    assert.deepEqual(hospitality.map((h) => [h.id, h.type]), [['p3', 'pousada']]);
    assert.deepEqual(buildAttractionIndex(places), []);
  });
});

describe('place-copy.json — regra de veracidade', () => {
  const ids = allPlaceCopyIds();
  const MEDIA = media as Record<string, unknown>;

  it('toda entrada pertence a um atrativo do pacote de mídia e está completa', () => {
    assert.ok(ids.length > 0);
    for (const id of ids) {
      assert.ok(MEDIA[id], `copy sem mídia: ${id}`);
      const c = placeCopyFor(id);
      assert.ok(c, id);
      for (const k of ['chamada', 'proposta_valor', 'para_quem', 'convite'] as const) {
        assert.ok(c![k].trim().length > 0, `${id}.${k}`);
      }
      assert.ok(c!.experiencias.length >= 2, `${id}.experiencias`);
      if (c!.revisar) assert.ok(c!.nota_revisao, `${id} revisar sem nota`);
    }
  });

  it('sem preço, superlativo ou distância inventada', () => {
    const banned = [/R\$/, /\bmaior(es)?\b/i, /\bmelhor(es)?\b/i, /\bkm\b/i, /\bprêmio/i, /\bo único\b/i];
    for (const id of ids) {
      const c = placeCopyFor(id)!;
      const text = [c.chamada, c.proposta_valor, c.para_quem, c.convite, ...c.experiencias].join(' ');
      for (const re of banned) assert.doesNotMatch(text, re, `${id}: ${re}`);
    }
  });
});

describe('#268 v1 — duplicado Beija-Flor escondido sem apagar dado', () => {
  it('mantém um card e esconde o id marcado revisar quando há duplicado', () => {
    const canonical = makePlace({ id: 'et41yrm3g2n10bb', name: 'Fervedouro Beija-Flor' });
    const duplicate = makePlace({ id: 'ihqus0vqfwipj73', name: 'Fervedouro Beija-Flor' });
    const places = [duplicate, canonical];
    assert.deepEqual(buildAttractionIndex(places).map((c) => c.id), ['et41yrm3g2n10bb']);
    assert.equal(findPublicAttraction(places, 'ihqus0vqfwipj73'), null);
    assert.deepEqual(Object.keys(buildSituationMap(places)), ['et41yrm3g2n10bb']);
  });
  it('se só o marcado revisar existir, ele continua visível', () => {
    const only = makePlace({ id: 'ihqus0vqfwipj73', name: 'Fervedouro Beija-Flor' });
    assert.deepEqual(buildAttractionIndex([only]).map((c) => c.id), ['ihqus0vqfwipj73']);
  });
});

describe('#495 P0 UX turista — sintéticos, slugs de detalhe, busca e hospedagem', () => {
  it('oculta sintéticos e testes por critério robusto em atrativos, hospedagem, mapa e detalhe (/sint[eé]tic/i => 0)', () => {
    const places = [
      makePlace({ id: ID_CEICA, name: 'Fervedouro do Ceiça', type: 'fervedouro' }),
      makePlace({ id: 'syn1', name: 'Fervedouro Sintetico OP', type: 'fervedouro' }),
      makePlace({ id: 'syn2', name: 'Sintetico Muse 20261220', type: 'fervedouro' }),
      makePlace({ id: 'syn3', name: 'Cachoeira Sintética QA', type: 'cachoeira' }),
      makePlace({ id: 'syn4', name: 'Atrativo Teste E2E', type: 'cachoeira' }),
      makePlace({ id: 'hosp_syn', name: 'Pousada Sintetica OP', type: 'pousada', latitude: -10.55, longitude: -46.42 }),
      makePlace({ id: 'hosp_real', name: 'Pousada Real Jalapão', type: 'pousada', latitude: -10.56, longitude: -46.43 }),
    ];

    const attrIndex = buildAttractionIndex(places);
    const hospIndex = buildHospitalityIndex(places);
    const mapMarkers = projectMapMarkers(places);
    const hospMarkers = projectHospitalityMarkers(places);

    assert.deepEqual(attrIndex.map((c) => c.id), [ID_CEICA]);
    assert.deepEqual(hospIndex.map((h) => h.id), ['hosp_real']);
    assert.equal(attrIndex.filter((c) => /sint[eé]tic/i.test(c.title)).length, 0);
    assert.equal(hospIndex.filter((h) => /sint[eé]tic/i.test(h.title)).length, 0);
    assert.equal(mapMarkers.filter((m) => /sint[eé]tic/i.test(m.name)).length, 0);
    assert.equal(hospMarkers.filter((m) => /sint[eé]tic/i.test(m.name)).length, 0);
    assert.equal(findPublicAttraction(places, 'syn1'), null);
    assert.equal(isSyntheticPlace({ name: 'Fervedouro Sintetico OP' }), true);
    assert.equal(isSyntheticPlace({ name: 'Dunas do Jalapão' }), false);
  });

  it('todo card listado resolve por id e por slug legível (ex.: dunas-do-jalapao, lagoa-do-japones)', () => {
    const dunas = makePlace({ id: '8ueo8cvlgayz5x4', name: 'Dunas do Jalapão', type: 'atrativo_cultural' });
    const lagoa = makePlace({ id: 'lagoa1234567890', name: 'Lagoa do Japonês', type: 'cachoeira' });
    const places = [dunas, lagoa];
    const index = buildAttractionIndex(places);

    for (const card of index) {
      assert.equal(findPublicAttraction(places, card.id)?.id, card.id);
      assert.equal(findPublicAttraction(places, attractionSlug(card))?.id, card.id);
    }
    assert.equal(findPublicAttraction(places, 'dunas-do-jalapao')?.id, '8ueo8cvlgayz5x4');
    assert.equal(findPublicAttraction(places, 'lagoa-do-japones')?.id, 'lagoa1234567890');
    assert.equal(findPublicAttraction(places, 'inexistente-slug'), null);
  });

  it('busca por nome é tolerante a acento e caixa e combina com município e tipo', () => {
    assert.equal(matchesSearchQuery('Lagoa do Japonês', 'japones'), true);
    assert.equal(matchesSearchQuery('Dunas do Jalapão', 'DUNAS'), true);
    assert.equal(matchesSearchQuery('Fervedouro do Ceiça', 'ceica'), true);
    assert.equal(matchesSearchQuery('Cachoeira da Velha', 'dunas'), false);

    const cards = buildAttractionIndex([
      makePlace({ id: ID_CEICA, name: 'Fervedouro do Ceiça', type: 'fervedouro' }),
      makePlace({ id: ID_VELHA, name: 'Cachoeira da Velha', type: 'cachoeira' }),
      makePlace({ id: 'lagoa1234567890', name: 'Lagoa do Japonês', type: 'cachoeira' }),
    ]);

    assert.deepEqual(
      filterAttractionCards(cards, { tipo: null, municipio: null, q: 'japones' }).map((c) => c.id),
      ['lagoa1234567890'],
    );
    assert.deepEqual(
      filterAttractionCards(cards, { tipo: 'cachoeira', municipio: 'Mateiros', q: 'velha' }).map((c) => c.id),
      [ID_VELHA],
    );
    assert.deepEqual(
      filterAttractionCards(cards, { tipo: 'fervedouro', municipio: 'Mateiros', q: 'velha' }),
      [],
    );
  });

  it('hospedagem expõe apenas dados existentes (sem inventar telefone/preço) e deduplica nomes idênticos', () => {
    const places = [
      makePlace({
        id: 'h1',
        name: 'Pousada Cerrado',
        type: 'pousada',
        contact_phone: '(63) 99999-0000',
        operating_hours: '07:00-22:00',
        description: 'Café da manhã regional.',
        latitude: -10.551,
        longitude: -46.421,
      }),
      makePlace({
        id: 'h2',
        name: 'Pousada Cerrado',
        type: 'pousada',
        contact_phone: '',
        operating_hours: '',
        latitude: -10.551,
        longitude: -46.421,
      }),
      makePlace({
        id: 'h3',
        name: 'Restaurante Sabor da Terra',
        type: 'restaurante',
        contact_phone: '',
        operating_hours: '',
        description: '',
        latitude: 0,
        longitude: 0,
      }),
    ];

    const list = buildHospitalityIndex(places);
    assert.equal(list.length, 2);
    const pousada = list.find((h) => h.id === 'h1');
    const rest = list.find((h) => h.id === 'h3');
    assert.equal(pousada?.contactPhone, '(63) 99999-0000');
    assert.equal(pousada?.operatingHours, '07:00–22:00');
    assert.equal(pousada?.mapExact, true);
    assert.equal(rest?.contactPhone, null);
    assert.equal(rest?.operatingHours, null);
    assert.equal(rest?.mapExact, false);
    assert.match(rest?.mapUrl ?? '', /google\.com\/maps/);
  });
});

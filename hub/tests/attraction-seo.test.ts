import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { PlaceWithStats } from '../src/lib/types';
import {
  buildAtrativosRobots,
  buildAtrativosSitemap,
  buildTouristAttractionJsonLd,
  parseOperatingHours,
  priceReferenceFor,
  priceReferenceProperties,
  resolveSiteUrl,
  serializeJsonLd,
} from '../src/lib/attraction-seo';
import { mapLinkFor, pickAttractionVisual } from '../src/lib/public-attractions';
import { fmtDateBRDisplay, isoTimeBRT } from '../src/lib/tz';
import prices from '../src/data/place-price-reference.json';

const SITE = 'https://hub.exemplo.org';
// Ids reais do pacote de mídia.
const ID_CEICA = 'gc8g1v2cvo6kj82'; // Fervedouro do Ceiça — Mateiros, com foto creditada
const ID_FORMIGA = 'y3gm05apdmeluh7'; // Cachoeira do Formiga — preço de referência R$ 75

function makePlace(o: Partial<PlaceWithStats> = {}): PlaceWithStats {
  return {
    id: o.id ?? ID_CEICA,
    name: o.name ?? 'Fervedouro do Ceiça',
    type: o.type ?? 'fervedouro',
    latitude: o.latitude ?? -10.545,
    longitude: o.longitude ?? -46.421,
    capacity_total: 10,
    owner_name: 'Fulano de Tal',
    contact_phone: '+55 63 99999-0000',
    status: o.status ?? 'active',
    description: '',
    operating_hours: o.operating_hours ?? '',
    image: o.image ?? null,
    created_at_v2: '',
    approved_at: '',
    community_approval_status: o.community_approval_status,
    requires_community_approval: o.requires_community_approval,
    public_layer_visibility: o.public_layer_visibility,
    currentOccupancy: 0,
    peopleOnSite: 0,
    occupancyRatio: 0,
    todayPax: 0,
    todayVisitsCount: 0,
    avgDurationMinutes: null,
    dailyTurnover: 0,
    capacityLevel: 'ok',
    capacityDaily: null,
    dailyQuotaRatio: null,
    capacityShifts: [],
    capacitySourceNorm: null,
    capacityStatus: 'cadastro_local',
    managingAuthority: null,
    communityApprovalStatus: 'not_required',
    capacityVersion: null,
    maxPaxPerGuide: null,
  } as PlaceWithStats;
}

function ld(place: PlaceWithStats, siteUrl: string | null = SITE) {
  return buildTouristAttractionJsonLd(place, { visual: pickAttractionVisual(place, '1200x0'), siteUrl });
}

describe('tz.ts — horas e datas para dados estruturados', () => {
  it('hora local vira ISO com offset de Brasília', () => {
    assert.equal(isoTimeBRT('8:00'), '08:00:00-03:00');
    assert.equal(isoTimeBRT('17:30'), '17:30:00-03:00');
    assert.equal(isoTimeBRT('24:00'), null);
    assert.equal(isoTimeBRT('8h'), null);
  });
  it('data YYYY-MM-DD vira DD/MM/AAAA sem passar por Date', () => {
    assert.equal(fmtDateBRDisplay('2026-12-12'), '12/12/2026');
    assert.equal(fmtDateBRDisplay('12/12/2026'), null);
  });
});

describe('parseOperatingHours', () => {
  it('aceita os formatos usados no cadastro', () => {
    const exp = { opens: '08:00:00-03:00', closes: '17:00:00-03:00' };
    assert.deepEqual(parseOperatingHours('08:00-17:00'), exp);
    assert.deepEqual(parseOperatingHours('8h às 17h'), exp);
    assert.deepEqual(parseOperatingHours('08h - 17h'), exp);
    assert.deepEqual(parseOperatingHours('06:00–18:30'), { opens: '06:00:00-03:00', closes: '18:30:00-03:00' });
  });
  it('omite o que não reconhece, em vez de inventar', () => {
    for (const raw of ['', 'Todos os dias', '08:00', '18:00-08:00', '25:00-26:00', 'seg a sex 8-17']) {
      assert.equal(parseOperatingHours(raw), null, raw);
    }
    assert.equal(parseOperatingHours(null), null);
  });
});

describe('preço de referência', () => {
  it('fica em sincronia com ops/places-media/precos-referencia.json', () => {
    const ops = JSON.parse(
      readFileSync(join(process.cwd(), '..', 'ops', 'places-media', 'precos-referencia.json'), 'utf8'),
    ) as Array<Record<string, unknown>>;
    const esperado = ops.filter(
      (it) =>
        !it.comunidade &&
        (it.status === 'referencia' || it.status === 'faixa') &&
        (it.inteira_centavos || (Array.isArray(it.faixa_centavos) && it.faixa_centavos[0])),
    );
    const hub = prices as Record<string, Record<string, unknown>>;
    assert.deepEqual(Object.keys(hub).sort(), esperado.map((it) => it.place_id as string).sort());
    for (const it of esperado) {
      const h = hub[it.place_id as string];
      assert.equal(h.inteira_centavos, it.inteira_centavos ?? null);
      assert.deepEqual(h.faixa_centavos, it.faixa_centavos ?? null);
      assert.equal(h.consultado_em, it.consultado_em);
      assert.equal(h.confianca, it.confianca ?? null);
    }
  });
  it('sai como PropertyValue marcado "a confirmar", com data e confiança', () => {
    const props = priceReferenceProperties(priceReferenceFor(ID_FORMIGA));
    assert.equal(props.length, 1);
    assert.equal(props[0]['@type'], 'PropertyValue');
    assert.equal(props[0].value, 75);
    assert.equal(props[0].unitText, 'BRL');
    assert.match(String(props[0].name), /a confirmar/);
    assert.match(String(props[0].description), /12\/12\/2026, confiança média/);
  });
  it('faixa vira minValue/maxValue', () => {
    const p = priceReferenceProperties({
      status: 'faixa', inteira_centavos: null, meia_centavos: null,
      faixa_centavos: [2000, 2500], confianca: 'baixa', consultado_em: '2026-12-12',
    });
    assert.equal(p[0].minValue, 20);
    assert.equal(p[0].maxValue, 25);
  });
  it('sem referência, sem preço', () => {
    assert.deepEqual(priceReferenceProperties(priceReferenceFor('nao-existe')), []);
  });
});

describe('JSON-LD TouristAttraction', () => {
  it('nome, descrição, município e URL canônica', () => {
    const d = ld(makePlace())!;
    assert.equal(d['@context'], 'https://schema.org');
    assert.equal(d['@type'], 'TouristAttraction');
    assert.equal(d.url, `${SITE}/atrativos/${ID_CEICA}`);
    assert.equal(d['@id'], `${SITE}/atrativos/${ID_CEICA}#atrativo`);
    assert.ok(String(d.name).length > 0);
    assert.ok(String(d.description).length > 0);
    assert.deepEqual(d.address, {
      '@type': 'PostalAddress', addressLocality: 'Mateiros', addressRegion: 'TO', addressCountry: 'BR',
    });
  });
  it('sem URL pública conhecida, omite url/@id', () => {
    const d = ld(makePlace(), null)!;
    assert.equal(d.url, undefined);
    assert.equal(d['@id'], undefined);
  });
  it('imagem só quando o visual é foto', () => {
    const comFoto = ld(makePlace({ image: 'principal.jpg' }))!;
    assert.match(String(comFoto.image), /\/api\/files\/places\/gc8g1v2cvo6kj82\/principal\.jpg\?thumb=1200x0$/);
    const semFoto = ld(makePlace({ image: null }))!;
    assert.equal(pickAttractionVisual(makePlace({ image: null })).kind, 'icon');
    assert.equal(semFoto.image, undefined);
  });
  it('geo só para atrativo da lista curada do mapa (mesma regra do link de mapa)', () => {
    const curado = makePlace();
    assert.equal(ld(curado)!.geo !== undefined, mapLinkFor(curado).exact);
    const foraDaLista = makePlace({ id: 'plc_novo', name: 'Fervedouro Inventado de Teste' });
    assert.equal(mapLinkFor(foraDaLista).exact, false);
    assert.equal(ld(foraDaLista)!.geo, undefined);
  });
  it('horário quando o cadastro tem formato reconhecível', () => {
    const d = ld(makePlace({ operating_hours: '08:00-17:00' }))!;
    assert.deepEqual(d.openingHoursSpecification, {
      '@type': 'OpeningHoursSpecification', opens: '08:00:00-03:00', closes: '17:00:00-03:00',
    });
    assert.equal(ld(makePlace({ operating_hours: '' }))!.openingHoursSpecification, undefined);
  });
  it('preço de referência entra como additionalProperty', () => {
    const d = ld(makePlace({ id: ID_FORMIGA, name: 'Cachoeira do Formiga', type: 'cachoeira' }))!;
    const props = d.additionalProperty as Array<Record<string, unknown>>;
    assert.equal(props[0].value, 75);
  });
  it('nunca expõe responsável, telefone ou dados operacionais', () => {
    const s = serializeJsonLd(ld(makePlace({ operating_hours: '08:00-17:00', image: 'a.jpg' })));
    assert.doesNotMatch(s, /Fulano|99999|owner|contact|capacity|tablet/i);
  });
  it('local não publicável (CLPI pendente) não gera JSON-LD', () => {
    const p = makePlace({ type: 'praia_fluvial', requires_community_approval: true, community_approval_status: 'pending' });
    assert.equal(ld(p), null);
  });
  it('serialização não permite fechar a tag <script>', () => {
    const s = serializeJsonLd({ name: '</script><script>alert(1)</script>&' });
    assert.doesNotMatch(s, /<|>|&/);
    assert.deepEqual(JSON.parse(s), { name: '</script><script>alert(1)</script>&' });
  });
});

describe('URL pública do hub', () => {
  it('HUB_PUBLIC_URL tem precedência e perde a barra final', () => {
    assert.equal(resolveSiteUrl('https://hub.exemplo.org/', 'http', 'outro.host'), SITE);
  });
  it('sem env, usa o host da requisição (https por padrão)', () => {
    assert.equal(resolveSiteUrl(undefined, null, 'hub.exemplo.org'), SITE);
    assert.equal(resolveSiteUrl('', 'http, https', 'hub.exemplo.org'), 'http://hub.exemplo.org');
    assert.equal(resolveSiteUrl(undefined, null, 'localhost:3000'), 'http://localhost:3000');
  });
  it('host malformado não vira URL', () => {
    assert.equal(resolveSiteUrl(undefined, 'https', 'evil.com/<x>'), null);
    assert.equal(resolveSiteUrl(undefined, 'https', null), null);
  });
});

describe('sitemap.xml e robots.txt', () => {
  it('sitemap traz o índice e só atrativos publicáveis', () => {
    const places = [
      makePlace({ id: 'b_ok', name: 'Fervedouro B' }),
      makePlace({ id: 'a_ok', name: 'Cachoeira A', type: 'cachoeira' }),
      makePlace({ id: 'pousada', name: 'Pousada X', type: 'pousada' as PlaceWithStats['type'] }),
      makePlace({ id: 'clpi', type: 'praia_fluvial', requires_community_approval: true, community_approval_status: 'pending' }),
    ];
    const urls = buildAtrativosSitemap(SITE, places).map((e) => e.url);
    assert.deepEqual(urls, [`${SITE}/atrativos`, `${SITE}/atrativos/a_ok`, `${SITE}/atrativos/b_ok`]);
  });
  it('robots libera /atrativos e assets e bloqueia o resto', () => {
    const r = buildAtrativosRobots(SITE);
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    assert.ok((rule.allow as string[]).includes('/atrativos'));
    assert.ok((rule.allow as string[]).includes('/_next/static/'));
    assert.equal(rule.disallow, '/');
    assert.equal(r.sitemap, `${SITE}/sitemap.xml`);
    assert.equal(buildAtrativosRobots(null).sitemap, undefined);
  });
});

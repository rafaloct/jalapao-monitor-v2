import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isOfferActive,
  projectPublicOffer,
  type DailyOfferRecord,
} from '../src/lib/daily-offers';

function offer(patch: Partial<DailyOfferRecord> = {}): DailyOfferRecord {
  return {
    id: 'offer_synth',
    place_id: 'place_synth',
    category: 'meal_today',
    title: 'Almoço hoje',
    body: '',
    price_text: 'R$ 40 por pessoa',
    valid_from: '2026-12-13T14:00:00.000Z',
    valid_to: '2026-12-13T18:00:00.000Z',
    meeting_point: 'Portaria',
    max_pax: 20,
    contact_channel: 'on_site',
    broadcast_channels: ['fila_page', 'tv'],
    state: 'published',
    verification_status: 'unverified',
    origin: 'structured',
    source_role: 'operador',
    updated_at: '2026-12-13T13:00:00.000Z',
    ...patch,
  };
}

test('oferta vigente projeta só campos públicos', () => {
  const result = projectPublicOffer(
    offer(),
    { id: 'place_synth', name: 'Pousada Sintética' },
    new Date('2026-12-13T15:00:00.000Z'),
    'fila_page',
  );
  assert.ok(result);
  assert.equal(result?.title, 'Almoço hoje');
  assert.equal(result?.priceText, 'R$ 40 por pessoa');
  assert.equal(result?.contactLabel, 'Procure a portaria ou recepção');
  assert.equal('offer_id' in result!, false);
  assert.equal('op_id' in result!, false);
  assert.equal('verified_by' in result!, false);
});

test('vencida, revogada ou fora do canal não projeta', () => {
  const now = new Date('2026-12-13T19:00:00.000Z');
  assert.equal(isOfferActive(offer(), now, 'fila_page'), false);
  assert.equal(
    isOfferActive(
      offer({ valid_to: '2026-12-13T20:00:00.000Z', state: 'revoked' }),
      now,
      'fila_page',
    ),
    false,
  );
  assert.equal(isOfferActive(offer({ valid_to: '2026-12-13T20:00:00.000Z' }), now, 'guide_feed'), false);
});

test('texto livre pendente nunca projeta', () => {
  const result = projectPublicOffer(
    offer({ origin: 'free_text', verification_status: 'unverified' }),
    { id: 'place_synth', name: 'Pousada Sintética' },
    new Date('2026-12-13T15:00:00.000Z'),
    'fila_page',
  );
  assert.equal(result, null);
});

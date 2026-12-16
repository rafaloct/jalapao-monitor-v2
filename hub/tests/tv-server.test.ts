import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  sanitizeLegacyVisitForTv,
  sanitizePlaceForTv,
  sanitizePlaceVisitForTv,
  sanitizeReservationForTv,
} from '../src/lib/tv-server';
import type { LegacyVisit } from '../src/lib/places-service';
import type { Place, PlaceVisit, Reservation } from '../src/lib/types';

describe('tv-server · sanitização LGPD para o telão (/api/tv)', () => {
  it('remove owner_name e contact_phone de Place sem alterar dados territoriais', () => {
    const place: Place = {
      id: 'pl-1',
      name: 'Fervedouro do Soninho',
      type: 'fervedouro',
      latitude: -10.5,
      longitude: -46.6,
      capacity_total: 12,
      owner_name: 'Seu Antônio',
      contact_phone: '63999990000',
      status: 'active',
      description: 'Nascente',
      operating_hours: '08:00-17:00',
      created_at_v2: '2026-03-01T00:00:00Z',
      approved_at: '2026-03-01T00:00:00Z',
    };

    const sanitized = sanitizePlaceForTv(place);
    assert.equal(sanitized.owner_name, '');
    assert.equal(sanitized.contact_phone, '');
    assert.equal(sanitized.id, 'pl-1');
    assert.equal(sanitized.name, 'Fervedouro do Soninho');
    assert.equal(sanitized.capacity_total, 12);
  });

  it('substitui group_name por código efêmero G-### e limpa notas/origem/tablet_id de PlaceVisit', () => {
    const visit: PlaceVisit = {
      id: 'pv-abc123',
      place_id: 'pl-1',
      pax_qty: 4,
      arrival_time: '2026-12-15 12:00:00.000Z',
      entry_time: '2026-12-15 12:10:00.000Z',
      exit_time: null,
      status: 'visiting',
      tablet_id: 'TAB-01',
      notes: 'Grupo da Marina',
      group_name: 'Marina Silva',
      origin_city: 'Goiânia',
    };

    const sanitized = sanitizePlaceVisitForTv(visit);
    assert.notEqual(sanitized.group_name, 'Marina Silva');
    assert.match(sanitized.group_name ?? '', /^[GP]-/);
    assert.equal(sanitized.notes, null);
    assert.equal(sanitized.origin_city, null);
    assert.equal(sanitized.tablet_id, '');
    assert.equal(sanitized.pax_qty, 4);
  });

  it('remove guest_name, contact_phone, notes, origin_city e tablet_id de Reservation', () => {
    const res: Reservation = {
      id: 'res-1',
      place_id: 'pl-2',
      pax_qty: 6,
      guest_name: 'Joana Guia',
      contact_phone: '63988887777',
      scheduled_time: '2026-12-15 15:00:00.000Z',
      arrival_time: null,
      exit_time: null,
      status: 'reserva',
      notes: 'Almoço grupo 4x4',
      tablet_id: 'TAB-02',
      is_estimated: false,
      origin_city: 'Palmas',
    };

    const sanitized = sanitizeReservationForTv(res);
    assert.equal(sanitized.guest_name, '');
    assert.equal(sanitized.contact_phone, null);
    assert.equal(sanitized.notes, null);
    assert.equal(sanitized.origin_city, null);
    assert.equal(sanitized.tablet_id, null);
    assert.equal(sanitized.pax_qty, 6);
  });

  it('converte group_name de LegacyVisit para código público G-###', () => {
    const legacy: LegacyVisit = {
      id: 'leg-1',
      group_id: 'grp-999',
      atrativo: 'Fervedouro do Soninho',
      pax_qty: 3,
      arrival_time: '2026-12-15 12:00:00.000Z',
      entry_time: null,
      exit_time: null,
      status: 'fila',
      capacity_limit: 12,
      tablet_id: 'TAB-01',
      group_name: 'Família Souza',
    };

    const sanitized = sanitizeLegacyVisitForTv(legacy);
    assert.notEqual(sanitized.group_name, 'Família Souza');
    assert.match(sanitized.group_name ?? '', /^[GP]-/);
  });
});

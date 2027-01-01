import { ATRATIVOS_I18N } from './atrativos-i18n';
import pb from './pb';
import type { Place } from './types';
import { passesPublicGovernanceFilter } from './nearby-places';

export type DailyOfferChannel =
  | 'fila_page'
  | 'tv'
  | 'hub_feed'
  | 'guide_feed'
  | 'whatsapp_optin';

export interface DailyOfferRecord {
  id: string;
  place_id: string;
  category: string;
  title: string;
  body?: string;
  price_text?: string;
  valid_from: string;
  valid_to: string;
  meeting_point?: string;
  max_pax?: number | null;
  contact_channel: string;
  /** Modelo do app que gerou o aviso (`PlaceOfferTemplates`, lib/models/place_offer.dart). */
  template_ref?: string;
  broadcast_channels: string[] | string;
  state: string;
  verification_status: string;
  origin: string;
  source_role: string;
  updated_at?: string;
  updated?: string;
}

export type OfferContact = 'via_guide' | 'whatsapp_business' | 'on_site';

/** Título padrão de cada modelo do app; só ele tem tradução própria. */
const TEMPLATE_TITLES: Record<string, string> = ATRATIVOS_I18N.pt.offers.templates;

export interface PublicDailyOffer {
  category: string;
  /** Modelo do app quando o título é o padrão dele; `null` = título escrito pelo local. */
  templateRef: string | null;
  title: string;
  body: string | null;
  priceText: string | null;
  validFrom: string;
  validTo: string;
  meetingPoint: string | null;
  maxPax: number | null;
  contact: OfferContact;
  place: { placeId: string; name: string };
  meta: {
    sourceLabel: string;
    verificationLevel: 'none' | 'peer' | 'coordinator';
    updatedAt: string;
    validUntil: string;
  };
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function channels(value: DailyOfferRecord['broadcast_channels']): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === 'string' ? value.split(',').map((v) => v.trim()) : [];
}

export function isOfferActive(
  offer: DailyOfferRecord,
  now: Date,
  channel: DailyOfferChannel,
): boolean {
  const from = Date.parse(String(offer.valid_from).replace(' ', 'T'));
  const to = Date.parse(String(offer.valid_to).replace(' ', 'T'));
  const nowMs = now.getTime();
  if (offer.state !== 'published' || !Number.isFinite(from) || !Number.isFinite(to)) {
    return false;
  }
  return (
    from <= nowMs &&
    nowMs <= to &&
    channels(offer.broadcast_channels).includes(channel)
  );
}

export function projectPublicOffer(
  record: DailyOfferRecord,
  place: Pick<Place, 'id' | 'name'>,
  now: Date,
  channel: DailyOfferChannel,
): PublicDailyOffer | null {
  if (!isOfferActive(record, now, channel)) return null;
  if (record.origin === 'free_text' && record.verification_status !== 'verified') {
    return null;
  }

  const sourceLabels: Record<string, string> = {
    operador: 'Monitor de campo',
    gerente: 'Gestão do local',
    coordenador: 'Coordenação territorial',
  };
  return {
    category: record.category,
    templateRef:
      record.template_ref && TEMPLATE_TITLES[record.template_ref] === record.title.trim()
        ? record.template_ref
        : null,
    title: record.title,
    body: text(record.body),
    priceText: text(record.price_text),
    validFrom: record.valid_from,
    validTo: record.valid_to,
    meetingPoint: text(record.meeting_point),
    maxPax: typeof record.max_pax === 'number' ? record.max_pax : null,
    contact:
      record.contact_channel === 'via_guide' || record.contact_channel === 'whatsapp_business'
        ? record.contact_channel
        : 'on_site',
    place: { placeId: place.id, name: place.name },
    meta: {
      sourceLabel: sourceLabels[record.source_role] ?? 'Gestão do local',
      verificationLevel:
        record.verification_status === 'verified'
          ? record.source_role === 'coordenador'
            ? 'coordinator'
            : 'peer'
          : 'none',
      updatedAt: record.updated_at ?? record.updated ?? record.valid_from,
      validUntil: record.valid_to,
    },
  };
}

export async function fetchPublicOffersForPlace(
  place: Place,
  channel: DailyOfferChannel,
  now = new Date(),
): Promise<PublicDailyOffer[]> {
  if (!passesPublicGovernanceFilter(place)) return [];
  const records = await pb.collection('place_offers').getFullList<DailyOfferRecord>({
    filter: `place_id = "${place.id}" && state = "published"`,
    sort: 'valid_to',
  });
  return records
    .map((record) => projectPublicOffer(record, place, now, channel))
    .filter((offer): offer is PublicDailyOffer => offer !== null);
}

export async function fetchActivePublicOffers(
  places: ReadonlyArray<Place>,
  channel: DailyOfferChannel,
  now = new Date(),
): Promise<PublicDailyOffer[]> {
  const byId = new Map(
    places
      .filter(passesPublicGovernanceFilter)
      .map((place) => [place.id, place]),
  );
  const records = await pb.collection('place_offers').getFullList<DailyOfferRecord>({
    filter: 'state = "published"',
    sort: 'valid_to',
  });
  return records
    .map((record) => {
      const place = byId.get(record.place_id);
      return place ? projectPublicOffer(record, place, now, channel) : null;
    })
    .filter((offer): offer is PublicDailyOffer => offer !== null);
}

/**
 * Aviso do dia no idioma da página. Título padrão do app, preço e contato têm
 * tradução; o que o local escreveu à mão continua como publicado e é marcado
 * (`original`), para a tela dizer que está em português.
 */
import { ATRATIVOS_I18N, formatBRL, interpolate, type AtrativosLang } from './atrativos-i18n';
import type { PublicDailyOffer } from './daily-offers';

export interface LocalizedOffer {
  title: string;
  body: string | null;
  price: string | null;
  contact: string;
  meetingPoint: string | null;
  /** Há texto livre do local em português (sempre false em PT). */
  original: boolean;
  /** `lang` de cada campo que ficou em português, para leitor de tela e tradutor do navegador. */
  lang: { title?: 'pt-BR'; body?: 'pt-BR'; price?: 'pt-BR'; meetingPoint?: 'pt-BR' };
}

const PRICE_RE = /^R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?(?:\s+por\s+(pessoa|casal|grupo|dia|noite))?$/i;

/** "R$ 40 por pessoa" → "R$40 per person"; formato livre → `null`. */
export function localizePrice(text: string, lang: AtrativosLang): string | null {
  if (lang === 'pt') return text;
  const m = PRICE_RE.exec(text.trim());
  if (!m) return null;
  const t = ATRATIVOS_I18N[lang].offers;
  const cents = Number(m[1].replace(/\./g, '')) * 100 + Number(m[2] ?? 0);
  const price = m[2] ? formatBRL(cents, lang) : formatBRL(cents, lang).replace(/[.,]00(?=\D*$)/, '');
  const unit = m[3]?.toLowerCase() as keyof typeof t.priceUnits | undefined;
  return unit ? interpolate(t.pricePer, { price, unit: t.priceUnits[unit] }) : price;
}

export function localizeOffer(offer: PublicDailyOffer, lang: AtrativosLang): LocalizedOffer {
  const t = ATRATIVOS_I18N[lang].offers;
  const templates: Record<string, string> = t.templates;
  const templateTitle = offer.templateRef ? templates[offer.templateRef] : undefined;
  const price = offer.priceText ? localizePrice(offer.priceText, lang) : null;
  const meetingKey = offer.meetingPoint?.trim().toLowerCase() ?? '';
  const meetingPoints: Record<string, string> = t.meetingPoints;
  const meetingPoint = meetingPoints[meetingKey] ?? null;
  const mark = (untranslated: boolean) => (lang !== 'pt' && untranslated ? ('pt-BR' as const) : undefined);
  const langs = {
    title: mark(!templateTitle),
    body: mark(Boolean(offer.body)),
    price: mark(Boolean(offer.priceText) && price === null),
    meetingPoint: mark(Boolean(offer.meetingPoint) && meetingPoint === null),
  };
  return {
    title: templateTitle ?? offer.title,
    body: offer.body,
    price: price ?? offer.priceText,
    contact:
      offer.contact === 'via_guide'
        ? t.viaGuide
        : offer.contact === 'whatsapp_business'
          ? t.businessContact
          : t.onSite,
    meetingPoint: meetingPoint ?? offer.meetingPoint,
    original: Object.values(langs).some(Boolean),
    lang: langs,
  };
}

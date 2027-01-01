/**
 * Textos editoriais dos atrativos no idioma da página (só servidor: os JSONs
 * de tradução não entram no pacote do navegador).
 *
 * PT vem de `place-copy.json`/`place-media.json`; EN/ES, de
 * `place-copy-i18n.json` e `place-description-i18n.json`, curados à mão a
 * partir do PT, sem fato novo. `tests/i18n-completude.test.ts` falha no CI se
 * algum lugar publicado ficar sem tradução.
 */
import copyI18n from '../data/place-copy-i18n.json';
import descriptionI18n from '../data/place-description-i18n.json';
import { ATRATIVOS_I18N, interpolate, type AtrativosLang } from './atrativos-i18n';
import { placeSubtitle } from './place-media';
import {
  attractionDescription,
  municipioFor,
  photoLicense,
  placeCopyFor,
  type PlaceCopy,
} from './public-attractions';
import type { PlaceType } from './types';

type Translated<T> = Record<string, Record<Exclude<AtrativosLang, 'pt'>, T> | undefined>;
export type LocalizedCopy = Pick<
  PlaceCopy,
  'chamada' | 'proposta_valor' | 'experiencias' | 'para_quem' | 'convite'
>;

const COPY = copyI18n as Translated<LocalizedCopy>;
const DESCRIPTION = descriptionI18n as Translated<string>;

export function localizedCopy(placeId: string, lang: AtrativosLang): LocalizedCopy | null {
  const base = placeCopyFor(placeId);
  if (!base || lang === 'pt') return base;
  return COPY[placeId]?.[lang] ?? null;
}

export function localizedDescription(placeId: string, lang: AtrativosLang): string | null {
  return lang === 'pt' ? attractionDescription(placeId) : DESCRIPTION[placeId]?.[lang] ?? null;
}

/** Texto curto para `<meta name="description">` e dados estruturados. */
export function localizedMetaDescription(place: { id: string; type: PlaceType }, lang: AtrativosLang): string {
  const t = ATRATIVOS_I18N[lang];
  const municipio = municipioFor(place.id);
  const lead =
    localizedCopy(place.id, lang)?.proposta_valor ??
    localizedDescription(place.id, lang) ??
    placeSubtitle(place.id, lang) ??
    '';
  const type = t.placeType[place.type].singular;
  const where = municipio
    ? interpolate(t.meta.typeInPlace, { type, place: municipio })
    : interpolate(t.meta.typeOnly, { type });
  return `${lead} ${where}`.trim().slice(0, 300);
}

/** Licença da foto: nomes de licença ficam como são; frases são traduzidas. */
export function localizedLicense(placeId: string, lang: AtrativosLang): string | null {
  const raw = photoLicense(placeId);
  const t = ATRATIVOS_I18N[lang].license;
  if (raw === 'Public domain') return t.publicDomain;
  if (raw?.startsWith('Portal Oficial Municipal')) return t.municipalPortal;
  return raw;
}

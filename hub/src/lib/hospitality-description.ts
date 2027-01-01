/**
 * Descrição do cadastro de pousadas e restaurantes.
 *
 * O cadastro foi semeado a partir do CADASTUR com um texto padronizado
 * ("Coordenadas aproximadas da sede municipal — … CADASTUR 2026T3 — Hotel;
 * endereço: … Fonte: CADASTUR/MTur …"). Aqui ele vira dado estruturado, para
 * a tela montar a frase no idioma da página e deixar de mostrar a instrução
 * interna de campo ("corrigir via GPS…"). Texto fora do padrão é do próprio
 * estabelecimento: fica em `original`, e a tela diz que está em português.
 */
import { ATRATIVOS_I18N, interpolate, type AtrativosLang } from './atrativos-i18n';

export type CadasturCategory = 'pousada' | 'hotel' | 'cama_e_cafe' | 'matriz' | 'outro';

export interface HospitalityDescription {
  approxLocation: boolean;
  registration: { category: CadasturCategory; quarter: number; year: number } | null;
  address: string | null;
  original: string | null;
}

const APPROX_RE = /^Coordenadas aproximadas da sede municipal — corrigir via GPS no primeiro uso em campo\.\s*/;
const CADASTUR_RE =
  /^CADASTUR (\d{4})T([1-4]) — ([^;]+); endereço:\s*(.*?)\s*Fonte: CADASTUR\/MTur [^.]*\.(?:\s*Município: [^.]*\.)?\s*/;

const CATEGORY: Record<string, CadasturCategory> = {
  Pousada: 'pousada',
  Hotel: 'hotel',
  'Cama e Café': 'cama_e_cafe',
  Matriz: 'matriz',
};

export function parseHospitalityDescription(raw: string | null | undefined): HospitalityDescription | null {
  let rest = (raw ?? '').trim();
  if (!rest) return null;
  const approxLocation = APPROX_RE.test(rest);
  rest = rest.replace(APPROX_RE, '');
  const m = CADASTUR_RE.exec(rest);
  if (m) rest = rest.slice(m[0].length);
  return {
    approxLocation,
    registration: m ? { year: Number(m[1]), quarter: Number(m[2]), category: CATEGORY[m[3].trim()] ?? 'outro' } : null,
    address: m?.[4].replace(/\s+/g, ' ').replace(/\s*;\s*/g, ', ').trim() || null,
    original: rest.trim() || null,
  };
}

/** Frases prontas no idioma da página (sem o texto original). */
export function hospitalityDescriptionLines(d: HospitalityDescription, lang: AtrativosLang): string[] {
  const t = ATRATIVOS_I18N[lang].hospitality;
  return [
    ...(d.address ? [interpolate(t.address, { address: d.address })] : []),
    ...(d.approxLocation ? [t.approxLocation] : []),
    ...(d.registration
      ? [
          interpolate(t.registration, {
            category: t.category[d.registration.category],
            quarter: d.registration.quarter,
            year: d.registration.year,
          }),
          t.source,
        ]
      : []),
  ];
}

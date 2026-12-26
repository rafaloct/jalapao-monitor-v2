/**
 * Revisão Nikas/Sanjuán (respostas dos autores, dez/2026).
 * Regra define conjunto viável e conforme política; LLM só fraseia/
 * personaliza dentro dele. Feedback refina perfil progressivo.
 * Contrafactual honesto: noites, motivo principal × declarado, com
 * benchmark (fervedouro) contra inflação de autorrelato. Sem PII.
 */
export interface Candidate {
  id: string; open: boolean; quotaRatio: number; travelMin: number;
  accessible: boolean; priceBrl: number; tags: string[];
}
export interface VisitorProfile {
  maxTravelMin: number; needsAccessible: boolean; maxPriceBrl: number;
  interests: Record<string, number>; // pesos progressivos -1..1
}
export function feasibleSet(c: Candidate[], p: VisitorProfile): Candidate[] {
  return c.filter(x => x.open && x.quotaRatio <= 0.8 && x.travelMin <= p.maxTravelMin
    && (!p.needsAccessible || x.accessible) && x.priceBrl <= p.maxPriceBrl)
    .sort((a, b) => score(b, p) - score(a, p));
}
const score = (x: Candidate, p: VisitorProfile) =>
  x.tags.reduce((s, t) => s + (p.interests[t] ?? 0), 0) - x.travelMin / 600;
export type Feedback = 'accept' | 'reject' | 'modify';
export function applyFeedback(p: VisitorProfile, x: Candidate, f: Feedback): VisitorProfile {
  const d = f === 'accept' ? 0.25 : f === 'reject' ? -0.25 : 0.1;
  const interests = { ...p.interests };
  for (const t of x.tags) interests[t] = Math.max(-1, Math.min(1, (interests[t] ?? 0) + d));
  return { ...p, interests };
}
/** LLM nunca inventa destino: frase só pode citar ids do conjunto viável. */
export function llmPhraseAllowed(citedIds: string[], feasible: Candidate[]): boolean {
  const ok = new Set(feasible.map(x => x.id));
  return citedIds.length > 0 && citedIds.every(id => ok.has(id));
}
export interface CounterfactualAnswer {
  nights: number; mainPurposeCulture: boolean;
  culture: 'same' | 'fewer' | 'none'; cultureFewerNights?: number;
  benchmark: 'same' | 'fewer' | 'none'; benchmarkFewerNights?: number;
}
const lost = (a: CounterfactualAnswer, k: 'culture' | 'benchmark') =>
  a[k] === 'none' ? a.nights : a[k] === 'fewer' ? Math.min(a.nights, a[`${k}FewerNights`] ?? 0) : 0;
export function counterfactualNights(rows: CounterfactualAnswer[]) {
  const total = rows.reduce((s, r) => s + r.nights, 0);
  const main = rows.filter(r => r.mainPurposeCulture).reduce((s, r) => s + r.nights, 0);
  const stated = rows.reduce((s, r) => s + lost(r, 'culture'), 0);
  const bench = rows.reduce((s, r) => s + lost(r, 'benchmark'), 0);
  return {
    totalNights: total, mainPurposeShare: total ? main / total : 0,
    statedCultureDependentNights: stated, benchmarkDependentNights: bench,
    // Autorrelato inflado se cultura ≈ benchmark natural indispensável.
    inflationWarning: bench > 0 && stated / bench > 0.9,
    defensibleRange: [Math.min(main, stated), Math.max(main, stated)] as const,
  };
}

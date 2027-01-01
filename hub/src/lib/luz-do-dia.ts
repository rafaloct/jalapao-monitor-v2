/**
 * "O Jalapão pela luz do dia": cinco lugares ligados à luz real do território.
 *
 * Módulo puro (sem rede nem `window`). O horário do sol é calculado pela
 * equação solar da NOAA (erro de poucos minutos), para Mateiros (TO).
 *
 * Só entra lugar cuja ligação com a luz já está publicada no cadastro
 * (`visit_window_hint` em jalapao-clusters.ts e textos de place-copy.json).
 * Banho noturno fica fora: no cadastro é exclusivo para hóspedes.
 */
import { dateBRTStr, hhmmToBRT, minutesSinceMidnightBRT } from './tz';
import type { AttractionCard } from './public-attractions';

export const LUZ_REFERENCIA = { municipio: 'Mateiros', latitude: -10.5467, longitude: -46.4178 } as const;

export const LUZ_FASES = ['amanhecer', 'manha', 'sol_alto', 'fim_de_tarde', 'por_do_sol'] as const;
export type LuzFase = (typeof LUZ_FASES)[number];

const LUGAR_DA_FASE: Record<LuzFase, string> = {
  amanhecer: 'rs09rjb3k1ftpb7', // Serra do Espírito Santo
  manha: '5kmy7ikf5sl8id3', // Cânion Suçuapara
  sol_alto: 'dn4cdnff5xm60mw', // Fervedouro dos Buritis
  fim_de_tarde: '8ueo8cvlgayz5x4', // Dunas do Jalapão
  por_do_sol: 'umy9luqg6s4ujid', // Pedra Furada
};

/** Com menos lugares que isso a sequência não conta um dia: a faixa não aparece. */
export const LUZ_MINIMO_DE_MOMENTOS = 3;

export interface HorarioDoSol {
  /** Minutos desde a meia-noite de Brasília. */
  nascer: number;
  maisAlto: number;
  por: number;
}

const rad = (graus: number) => (graus * Math.PI) / 180;
const deg = (radianos: number) => (radianos * 180) / Math.PI;

/** Nascer, ponto mais alto e pôr do sol de uma data BRT ("YYYY-MM-DD"). */
export function horarioDoSol(dataBRT: string): HorarioDoSol {
  const meioDia = hhmmToBRT(dataBRT, '12:00').getTime();
  const seculo = (meioDia / 86_400_000 + 2_440_587.5 - 2_451_545) / 36_525;
  const longitudeMedia = (280.46646 + seculo * 36_000.76983) % 360;
  const anomalia = 357.52911 + seculo * 35_999.05029;
  const excentricidade = 0.016708634 - seculo * 0.000042037;
  const centro =
    Math.sin(rad(anomalia)) * 1.914602 +
    Math.sin(rad(2 * anomalia)) * 0.019993 +
    Math.sin(rad(3 * anomalia)) * 0.000289;
  const longitudeAparente =
    longitudeMedia + centro - 0.00569 - 0.00478 * Math.sin(rad(125.04 - 1934.136 * seculo));
  const obliquidade = 23.43929 - 0.0130042 * seculo + 0.00256 * Math.cos(rad(125.04 - 1934.136 * seculo));
  const declinacao = deg(Math.asin(Math.sin(rad(obliquidade)) * Math.sin(rad(longitudeAparente))));
  const y = Math.tan(rad(obliquidade / 2)) ** 2;
  const equacaoDoTempo =
    4 *
    deg(
      y * Math.sin(2 * rad(longitudeMedia)) -
        2 * excentricidade * Math.sin(rad(anomalia)) +
        4 * excentricidade * y * Math.sin(rad(anomalia)) * Math.cos(2 * rad(longitudeMedia)) -
        0.5 * y * y * Math.sin(4 * rad(longitudeMedia)) -
        1.25 * excentricidade * excentricidade * Math.sin(2 * rad(anomalia)),
    );
  const { latitude, longitude } = LUZ_REFERENCIA;
  // 90,833°: horizonte com refração e raio aparente do sol. BRT = UTC-3.
  const meioArco = deg(
    Math.acos(
      Math.cos(rad(90.833)) / (Math.cos(rad(latitude)) * Math.cos(rad(declinacao))) -
        Math.tan(rad(latitude)) * Math.tan(rad(declinacao)),
    ),
  );
  const maisAlto = 720 - 4 * longitude - equacaoDoTempo - 180;
  return { nascer: maisAlto - 4 * meioArco, maisAlto, por: maisAlto + 4 * meioArco };
}

/** Minutos desde a meia-noite → "05:47". */
export function fmtMinutos(minutos: number): string {
  const total = Math.round(minutos);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Duração curta, igual nos três idiomas: "2 h 10 min", "45 min". */
export function fmtDuracao(minutos: number): string {
  const total = Math.max(1, Math.round(minutos));
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  if (horas === 0) return `${resto} min`;
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

export interface LuzAgora {
  sol: HorarioDoSol;
  /** `null` à noite. */
  fase: LuzFase | null;
  /** Posição do sol entre o nascer (0) e o pôr (1); `null` abaixo do horizonte. */
  posicao: number | null;
  /** De dia: quanto falta para o pôr do sol. À noite: próximo nascer. */
  proximo: { evento: 'por'; faltam: number } | { evento: 'nascer'; horario: string };
}

export function luzAgora(agora: Date): LuzAgora {
  const sol = horarioDoSol(dateBRTStr(agora));
  const minuto = minutesSinceMidnightBRT(agora);
  const deDia = minuto >= sol.nascer && minuto < sol.por;

  let fase: LuzFase | null = null;
  if (minuto >= sol.nascer - 45 && minuto < sol.nascer + 60) fase = 'amanhecer';
  else if (minuto >= sol.nascer + 60 && minuto < sol.maisAlto - 60) fase = 'manha';
  else if (minuto >= sol.maisAlto - 60 && minuto < sol.maisAlto + 150) fase = 'sol_alto';
  else if (minuto >= sol.maisAlto + 150 && minuto < sol.por - 30) fase = 'fim_de_tarde';
  else if (minuto >= sol.por - 30 && minuto < sol.por + 25) fase = 'por_do_sol';

  if (deDia) {
    return {
      sol,
      fase,
      posicao: (minuto - sol.nascer) / (sol.por - sol.nascer),
      proximo: { evento: 'por', faltam: sol.por - minuto },
    };
  }
  const diaDoNascer = minuto < sol.nascer ? agora : new Date(agora.getTime() + 86_400_000);
  const nascer = horarioDoSol(dateBRTStr(diaDoNascer)).nascer;
  return { sol, fase, posicao: null, proximo: { evento: 'nascer', horario: fmtMinutos(nascer) } };
}

export interface MomentoDeLuz {
  fase: LuzFase;
  card: AttractionCard;
}

/** Momentos na ordem do dia, só com atrativos hoje visíveis na lista pública. */
export function momentosDeLuz(cards: readonly AttractionCard[]): MomentoDeLuz[] {
  const porId = new Map(cards.map((c) => [c.id, c]));
  const momentos = LUZ_FASES.flatMap((fase) => {
    const card = porId.get(LUGAR_DA_FASE[fase]);
    return card ? [{ fase, card }] : [];
  });
  return momentos.length >= LUZ_MINIMO_DE_MOMENTOS ? momentos : [];
}

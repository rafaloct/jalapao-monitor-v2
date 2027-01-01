/**
 * Textos do clima por idioma: condições do CPTEC, avisos do INMET e idade da
 * leitura. Puro, testável em tests/clima-i18n.test.ts.
 *
 * O INMET publica evento, grau e riscos só em português, com frases
 * padronizadas. Aqui cada frase conhecida tem tradução; se qualquer trecho
 * não for reconhecido, `translateRisk` devolve `null` e a tela mostra o texto
 * oficial identificado como português. Aviso de perigo nunca é adivinhado.
 */
import {
  ATRATIVOS_I18N,
  formatDayMonth,
  interpolate,
  type AtrativosLang,
} from './atrativos-i18n';
import type { AvisoInmet } from './clima';

type Tri = Record<AtrativosLang, string>;
const tri = (pt: string, en: string, es: string): Tri => ({ pt, en, es });

// Tabela oficial de siglas do serviço XML do CPTEC/INPE
// (https://servicos.cptec.inpe.br/XML/, "Siglas das condições do tempo").
export const CPTEC_CONDITIONS: Record<string, Tri> = {
  ec: tri('Encoberto com chuvas isoladas', 'Overcast with isolated showers', 'Cubierto con lluvias aisladas'),
  ci: tri('Chuvas isoladas', 'Isolated showers', 'Lluvias aisladas'),
  c: tri('Chuva', 'Rain', 'Lluvia'),
  in: tri('Instável', 'Unsettled', 'Inestable'),
  pp: tri('Possibilidade de pancadas de chuva', 'Possible showers', 'Posibles chaparrones'),
  cm: tri('Chuva pela manhã', 'Rain in the morning', 'Lluvia por la mañana'),
  cn: tri('Chuva à noite', 'Rain at night', 'Lluvia por la noche'),
  pt: tri('Pancadas de chuva à tarde', 'Showers in the afternoon', 'Chaparrones por la tarde'),
  pm: tri('Pancadas de chuva pela manhã', 'Showers in the morning', 'Chaparrones por la mañana'),
  np: tri('Nublado e pancadas de chuva', 'Cloudy with showers', 'Nublado con chaparrones'),
  pc: tri('Pancadas de chuva', 'Showers', 'Chaparrones'),
  pn: tri('Parcialmente nublado', 'Partly cloudy', 'Parcialmente nublado'),
  cv: tri('Chuvisco', 'Drizzle', 'Llovizna'),
  ch: tri('Chuvoso', 'Rainy', 'Lluvioso'),
  t: tri('Tempestade', 'Thunderstorm', 'Tormenta'),
  ps: tri('Predomínio de sol', 'Mostly sunny', 'Mayormente soleado'),
  e: tri('Encoberto', 'Overcast', 'Cubierto'),
  n: tri('Nublado', 'Cloudy', 'Nublado'),
  cl: tri('Céu claro', 'Clear sky', 'Cielo despejado'),
  nv: tri('Nevoeiro', 'Fog', 'Niebla'),
  g: tri('Geada', 'Frost', 'Helada'),
  ne: tri('Neve', 'Snow', 'Nieve'),
  nd: tri('Condição não definida', 'Condition not defined', 'Condición no definida'),
  pnt: tri('Pancadas de chuva à noite', 'Showers at night', 'Chaparrones por la noche'),
  psc: tri('Possibilidade de chuva', 'Possible rain', 'Posible lluvia'),
  pcm: tri('Possibilidade de chuva pela manhã', 'Possible rain in the morning', 'Posible lluvia por la mañana'),
  pct: tri('Possibilidade de chuva à tarde', 'Possible rain in the afternoon', 'Posible lluvia por la tarde'),
  pcn: tri('Possibilidade de chuva à noite', 'Possible rain at night', 'Posible lluvia por la noche'),
  npt: tri('Nublado com pancadas à tarde', 'Cloudy with afternoon showers', 'Nublado con chaparrones por la tarde'),
  npn: tri('Nublado com pancadas à noite', 'Cloudy with showers at night', 'Nublado con chaparrones por la noche'),
  ncn: tri('Nublado com possibilidade de chuva à noite', 'Cloudy, possible rain at night', 'Nublado con posible lluvia por la noche'),
  nct: tri('Nublado com possibilidade de chuva à tarde', 'Cloudy, possible rain in the afternoon', 'Nublado con posible lluvia por la tarde'),
  ncm: tri('Nublado com possibilidade de chuva pela manhã', 'Cloudy, possible rain in the morning', 'Nublado con posible lluvia por la mañana'),
  npm: tri('Nublado com pancadas pela manhã', 'Cloudy with morning showers', 'Nublado con chaparrones por la mañana'),
  npp: tri('Nublado com possibilidade de chuva', 'Cloudy, possible rain', 'Nublado con posible lluvia'),
  vn: tri('Variação de nebulosidade', 'Variable cloudiness', 'Nubosidad variable'),
  ct: tri('Chuva à tarde', 'Rain in the afternoon', 'Lluvia por la tarde'),
  ppn: tri('Possibilidade de pancadas de chuva à noite', 'Possible showers at night', 'Posibles chaparrones por la noche'),
  ppt: tri('Possibilidade de pancadas de chuva à tarde', 'Possible showers in the afternoon', 'Posibles chaparrones por la tarde'),
  ppm: tri('Possibilidade de pancadas de chuva pela manhã', 'Possible showers in the morning', 'Posibles chaparrones por la mañana'),
};

/** Rótulo da condição; sigla fora da tabela vira "não definida", nunca o código cru. */
export function conditionLabel(code: string, lang: AtrativosLang): string {
  return (CPTEC_CONDITIONS[code.trim().toLowerCase()] ?? CPTEC_CONDITIONS.nd)[lang];
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// ── Avisos do INMET ─────────────────────────────────────────────────────────

/** Evento do aviso, pela grafia normalizada que o INMET publica. */
export const INMET_EVENTS: Record<string, Tri> = {
  'chuvas intensas': tri('Chuvas Intensas', 'Heavy rain', 'Lluvias intensas'),
  'acumulado de chuva': tri('Acumulado de Chuva', 'Accumulated rainfall', 'Lluvia acumulada'),
  tempestade: tri('Tempestade', 'Thunderstorm', 'Tormenta'),
  'tempestade de raios': tri('Tempestade de Raios', 'Lightning storm', 'Tormenta eléctrica'),
  granizo: tri('Granizo', 'Hail', 'Granizo'),
  vendaval: tri('Vendaval', 'Windstorm', 'Vendaval'),
  'ventos costeiros': tri('Ventos Costeiros', 'Coastal winds', 'Vientos costeros'),
  'ventos intensos': tri('Ventos Intensos', 'Strong winds', 'Vientos intensos'),
  'baixa umidade': tri('Baixa Umidade', 'Low humidity', 'Baja humedad'),
  'onda de calor': tri('Onda de Calor', 'Heat wave', 'Ola de calor'),
  'onda de frio': tri('Onda de Frio', 'Cold wave', 'Ola de frío'),
  friagem: tri('Friagem', 'Cold spell', 'Ola de frío'),
  'declinio de temperatura': tri('Declínio de Temperatura', 'Temperature drop', 'Descenso de temperatura'),
  geada: tri('Geada', 'Frost', 'Helada'),
  nevoeiro: tri('Nevoeiro', 'Fog', 'Niebla'),
  neve: tri('Neve', 'Snow', 'Nieve'),
  estiagem: tri('Estiagem', 'Dry spell', 'Sequía'),
};

export const INMET_SEVERITY: Record<string, Tri> = {
  'perigo potencial': tri('perigo potencial', 'potential danger', 'peligro potencial'),
  perigo: tri('perigo', 'danger', 'peligro'),
  'grande perigo': tri('grande perigo', 'great danger', 'gran peligro'),
};

const DEGREE: [RegExp, Tri][] = [
  [/^baixo risco (?=de |a |à )/, tri('Baixo risco de', 'Low risk of', 'Riesgo bajo de')],
  [/^grande risco (?=de |a |à )/, tri('Grande risco de', 'High risk of', 'Riesgo alto de')],
  [/^risco (?=de |a |à )/, tri('Risco de', 'Risk of', 'Riesgo de')],
];

/** Perigos citados nas frases "Baixo risco de …". */
const HAZARDS: Record<string, Tri> = {
  'corte de energia eletrica': tri('corte de energia elétrica', 'power cuts', 'cortes de electricidad'),
  'estragos em plantacoes': tri('estragos em plantações', 'crop damage', 'daños en los cultivos'),
  'queda de galhos de arvores': tri('queda de galhos de árvores', 'falling tree branches', 'caída de ramas de árboles'),
  'queda de arvores': tri('queda de árvores', 'falling trees', 'caída de árboles'),
  alagamentos: tri('alagamentos', 'flooding', 'inundaciones'),
  'pequenos alagamentos': tri('pequenos alagamentos', 'minor flooding', 'pequeñas inundaciones'),
  alagamento: tri('alagamento', 'flooding', 'inundaciones'),
  enxurradas: tri('enxurradas', 'flash floods', 'riadas'),
  'descargas eletricas': tri('descargas elétricas', 'lightning strikes', 'descargas eléctricas'),
  'danos em edificacoes': tri('danos em edificações', 'damage to buildings', 'daños en edificios'),
  destelhamento: tri('destelhamento', 'roof damage', 'daños en los techos'),
  'transtornos no transporte rodoviario': tri('transtornos no transporte rodoviário', 'road transport disruption', 'problemas en el transporte por carretera'),
  'grandes transtornos no transporte rodoviario': tri('grandes transtornos no transporte rodoviário', 'major road transport disruption', 'grandes problemas en el transporte por carretera'),
  deslizamentos: tri('deslizamentos', 'landslides', 'deslizamientos'),
  'deslizamentos de encostas': tri('deslizamentos de encostas', 'landslides', 'deslizamientos de laderas'),
  'pequenos deslizamentos': tri('pequenos deslizamentos', 'small landslides', 'pequeños deslizamientos'),
  'transbordamentos de rios': tri('transbordamentos de rios', 'rivers overflowing', 'desbordamientos de ríos'),
  'incendios florestais': tri('incêndios florestais', 'wildfires', 'incendios forestales'),
  'a saude': tri('danos à saúde', 'harm to health', 'daños a la salud'),
  saude: tri('danos à saúde', 'harm to health', 'daños a la salud'),
};

/** Medidas: chuva, vento, granizo, umidade, temperatura. Grupos = números. */
const MEASURES: [RegExp, Tri][] = [
  [
    /^chuva entre (\d+) e (\d+) ?mm\/h ou ate (\d+) ?mm\/dia$/,
    tri('Chuva entre {1} e {2} mm/h ou até {3} mm/dia', 'Rain of {1} to {2} mm/h or up to {3} mm/day', 'Lluvia de {1} a {2} mm/h o hasta {3} mm/día'),
  ],
  [
    /^chuva entre (\d+) e (\d+) ?mm\/h ou (\d+) e (\d+) ?mm\/dia$/,
    tri('Chuva entre {1} e {2} mm/h ou {3} e {4} mm/dia', 'Rain of {1} to {2} mm/h or {3} to {4} mm/day', 'Lluvia de {1} a {2} mm/h o de {3} a {4} mm/día'),
  ],
  [
    /^chuva superior a (\d+) ?mm\/h ou (?:maior que|superior a|acima de) (\d+) ?mm\/dia$/,
    tri('Chuva superior a {1} mm/h ou maior que {2} mm/dia', 'Rain above {1} mm/h or more than {2} mm/day', 'Lluvia superior a {1} mm/h o a más de {2} mm/día'),
  ],
  [
    /^ventos (?:intensos )?\((\d+)-(\d+) ?km\/h\)$/,
    tri('ventos intensos ({1}-{2} km/h)', 'strong winds ({1}–{2} km/h)', 'vientos intensos ({1}-{2} km/h)'),
  ],
  [
    /^ventos (?:variando )?entre (\d+) e (\d+) ?km\/h$/,
    tri('ventos entre {1} e {2} km/h', 'winds of {1} to {2} km/h', 'vientos de {1} a {2} km/h'),
  ],
  [
    /^ventos superiores a (\d+) ?km\/h$/,
    tri('ventos superiores a {1} km/h', 'winds above {1} km/h', 'vientos superiores a {1} km/h'),
  ],
  [/^queda de granizo$/, tri('queda de granizo', 'hail', 'caída de granizo')],
  [
    /^umidade relativa do ar variando entre (\d+)% e (\d+)%$/,
    tri('Umidade relativa do ar entre {1}% e {2}%', 'Relative humidity between {1}% and {2}%', 'Humedad relativa entre {1}% y {2}%'),
  ],
  [
    /^umidade relativa do ar abaixo de (\d+)%$/,
    tri('Umidade relativa do ar abaixo de {1}%', 'Relative humidity below {1}%', 'Humedad relativa por debajo del {1}%'),
  ],
  [
    /^temperatura (\d+) ?[ºo°]?c acima da media por periodo de (\d+) ate (\d+) dias$/,
    tri('Temperatura {1} °C acima da média por {2} a {3} dias', 'Temperature {1} °C above average for {2} to {3} days', 'Temperatura {1} °C por encima de la media durante {2} a {3} días'),
  ],
  [
    /^temperatura (\d+) ?[ºo°]?c acima da media por periodo maior do que (\d+) dias$/,
    tri('Temperatura {1} °C acima da média por mais de {2} dias', 'Temperature {1} °C above average for more than {2} days', 'Temperatura {1} °C por encima de la media durante más de {2} días'),
  ],
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function joinList(items: string[], lang: AtrativosLang): string {
  return new Intl.ListFormat(lang === 'pt' ? 'pt-BR' : lang === 'en' ? 'en-GB' : 'es', {
    type: 'conjunction',
  }).format(items);
}

function translateMeasure(part: string, lang: AtrativosLang): string | null {
  const text = part.replace(/^(?:e|com) /, '').trim();
  for (const [re, out] of MEASURES) {
    const m = re.exec(text);
    if (m) return interpolate(out[lang], Object.fromEntries(m.slice(1).map((v, i) => [String(i + 1), v])));
  }
  return null;
}

/** "A, B e C" → partes, sem quebrar "entre 20 e 30". */
function splitHazards(text: string): string[] {
  return text
    .split(/, | e (?:de )?(?=\D)/)
    .map((p) => p.replace(/^(?:e |de |ao? |à )+/, '').trim())
    .filter(Boolean);
}

function translateSentence(sentence: string, lang: AtrativosLang): string | null {
  const text = norm(sentence);
  for (const [re, label] of DEGREE) {
    if (!re.test(text)) continue;
    const list = splitHazards(text.replace(re, ''));
    const out = list.map((h) => HAZARDS[h]?.[lang]);
    if (out.length === 0 || out.some((h) => !h)) return null;
    return `${label[lang]} ${joinList(out as string[], lang)}.`;
  }
  const parts = text.split(/, | e (?=queda de granizo|ventos)/).filter(Boolean);
  const out = parts.map((p) => translateMeasure(p, lang));
  if (out.length === 0 || out.some((p) => !p)) return null;
  return `${cap((out as string[]).join(', '))}.`;
}

/** Riscos do aviso no idioma, ou `null` quando algum trecho não é conhecido. */
export function translateRisk(text: string, lang: AtrativosLang): string | null {
  if (lang === 'pt') return text;
  const sentences = text
    .split(/\.(?:\s+|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = sentences.map((s) => translateSentence(s, lang));
  if (out.length === 0 || out.some((s) => !s)) return null;
  return out.join(' ');
}

export interface InmetAlertText {
  line: string;
  risk: string | null;
  /** Trecho oficial sem tradução conhecida: vai com aviso e `lang="pt-BR"`. */
  original: string | null;
}

export function inmetAlertText(aviso: AvisoInmet, lang: AtrativosLang): InmetAlertText {
  const t = ATRATIVOS_I18N[lang].weather;
  const event = INMET_EVENTS[norm(aviso.descricao)];
  const severity = INMET_SEVERITY[norm(aviso.severidade)];
  const eventLabel = lang === 'pt' ? aviso.descricao : event?.[lang] ?? t.unknownEvent;
  const severityLabel = lang === 'pt' ? aviso.severidade.toLowerCase() : severity?.[lang] ?? '';
  const [date, time] = aviso.fim.split(' ');
  const line = interpolate(t.alertLine, {
    event: severityLabel ? `${eventLabel} (${severityLabel})` : eventLabel,
    places: aviso.municipios.join(', '),
    until: interpolate(t.alertUntil, { date: formatDayMonth(date, lang), time: (time ?? '').slice(0, 5) }),
  });
  const risk = aviso.riscos ? translateRisk(aviso.riscos, lang) : null;
  const pending = [
    lang !== 'pt' && !event ? aviso.descricao : null,
    lang !== 'pt' && aviso.severidade && !severity ? aviso.severidade : null,
    aviso.riscos && risk === null ? aviso.riscos : null,
  ].filter(Boolean);
  return { line, risk, original: pending.length > 0 ? pending.join(' · ') : null };
}

/** Idade legível da leitura: "há 25 min", "3 h ago", "hace 2 d". */
export function snapshotAge(fetchedAt: string, now: Date, lang: AtrativosLang): string {
  const t = ATRATIVOS_I18N[lang].weather;
  const ms = now.getTime() - new Date(fetchedAt).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return t.justNow;
  const min = Math.floor(ms / 60_000);
  if (min < 60) return interpolate(t.minutesAgo, { count: min });
  const h = Math.floor(min / 60);
  if (h < 48) return interpolate(t.hoursAgo, { count: h });
  return interpolate(t.daysAgo, { count: Math.floor(h / 24) });
}

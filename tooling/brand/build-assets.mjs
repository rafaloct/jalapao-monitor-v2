#!/usr/bin/env node
// Gera as peças de marca e comerciais do Jalapão Monitor a partir dos tokens
// TrioVia (hub/src/lib/triovia-palette.ts), da marca existente
// (hub/public/favicon.svg) e de capturas reais já versionadas em
// hub/public/captacao/. Nenhuma tela, número, preço ou cliente é desenhado
// aqui: o que aparece de produto é recorte de captura real.
//
// Uso: node tooling/brand/build-assets.mjs [--check]
//   --check  não grava; falha se algum arquivo gerado diferir do versionado.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CHECK = process.argv.includes('--check');

// Outfit (OFL, assets/fonts/OFL.txt) sem depender de fonte instalada.
const fc = mkdtempSync(join(tmpdir(), 'jm-fonts-'));
writeFileSync(
  join(fc, 'fonts.conf'),
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${join(ROOT, 'assets/fonts')}</dir><cachedir>${fc}</cachedir></fontconfig>`,
);
process.env.FONTCONFIG_FILE = join(fc, 'fonts.conf');
const sharp = createRequire(join(ROOT, 'hub/package.json'))('sharp');

const C = {
  teal: '#0B4F59', tealDeep: '#073840', copper: '#C85A17', sage: '#1F7A5C', quartz: '#D99B26',
  mineral: '#161D22', alabaster: '#FBF9F5', surface: '#F1ECE2', muted: '#667069', paper: '#FFFDF8',
  ok: '#1B5E20', okBg: '#EBF5EC', warn: '#8D4E00', warnBg: '#FFF4E5', danger: '#B71C1C', dangerBg: '#FDEDED',
};
const FONT = `font-family="Outfit"`;

// Marca existente: conteúdo de hub/public/favicon.svg (viewBox 64).
const markInner = readFileSync(join(ROOT, 'hub/public/favicon.svg'), 'utf8')
  .replace(/^[\s\S]*?<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '');
const mark = (x, y, size) => `<g transform="translate(${x} ${y}) scale(${size / 64})">${markInner}</g>`;
// Símbolo sem o quadro (para ícone maskable, com área segura).
const glyphInner = markInner.replace(/<rect[^>]*\/>/g, '');

const bar = (w, h = 10) =>
  `<rect width="${w * 0.6}" height="${h}" fill="${C.teal}"/><rect x="${w * 0.6}" width="${w * 0.28}" height="${h}" fill="${C.copper}"/><rect x="${w * 0.88}" width="${w * 0.12}" height="${h}" fill="${C.quartz}"/>`;

// Selo de situação: forma + rótulo, nunca só cor.
const SHAPES = {
  livre: (cx, cy, r, c) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/>`,
  movimentado: (cx, cy, r, c) => `<path d="M${cx} ${cy - r} L${cx + r} ${cy + r} L${cx - r} ${cy + r} Z" fill="${c}"/>`,
  lotado: (cx, cy, r, c) => `<rect x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" fill="${c}"/>`,
};
function chip(x, y, w, h, kind, label, fg, bg) {
  const fs = Math.round(h * 0.42);
  return `<rect x="${x + 5}" y="${y + 5}" width="${w}" height="${h}" fill="${C.mineral}"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg}" stroke="${C.mineral}" stroke-width="2"/>
${SHAPES[kind](x + h * 0.55, y + h / 2, h * 0.17, fg)}
<text x="${x + h * 0.95}" y="${y + h / 2 + fs * 0.35}" ${FONT} font-weight="600" font-size="${fs}" fill="${fg}">${label}</text>`;
}
const chips = (x, y, w, h, gap) =>
  chip(x, y, w, h, 'livre', 'Livre', C.ok, C.okBg) +
  chip(x, y + h + gap, w, h, 'movimentado', 'Movimentado', C.warn, C.warnBg) +
  chip(x, y + 2 * (h + gap), w, h, 'lotado', 'Lotado', C.danger, C.dangerBg);

const dune = (w, h, y) =>
  `<path d="M0 ${y + h * 0.55} Q${w * 0.22} ${y} ${w * 0.45} ${y + h * 0.4} T${w} ${y + h * 0.2} L${w} ${y + h} L0 ${y + h} Z" fill="${C.copper}"/>
<path d="M0 ${y + h * 0.55} Q${w * 0.22} ${y} ${w * 0.45} ${y + h * 0.4} T${w} ${y + h * 0.2}" fill="none" stroke="${C.quartz}" stroke-width="${Math.max(3, h * 0.06)}"/>`;

const label = (x, y, text, size, fill = C.copper) =>
  `<text x="${x}" y="${y}" ${FONT} font-weight="600" font-size="${size}" letter-spacing="${size * 0.14}" fill="${fill}">${text}</text>`;

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

// Cartão horizontal do app do turista (arte de destaque da Play e OG).
function touristCard(w, h) {
  const s = h / 500;
  const px = 64 * s;
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${C.alabaster}"/>
${dune(w, 90 * s, h - 90 * s)}
${bar(w, 10 * s)}
${mark(px, 96 * s, 96 * s)}
${label(px + 120 * s, 132 * s, 'TERRITÓRIO DO JALAPÃO · TOCANTINS', 17 * s)}
<text x="${px + 120 * s}" y="${180 * s}" ${FONT} font-weight="700" font-size="${44 * s}" fill="${C.mineral}">Atrativos do Jalapão</text>
<text x="${px}" y="${262 * s}" ${FONT} font-weight="700" font-size="${40 * s}" fill="${C.teal}">Veja como está cada</text>
<text x="${px}" y="${310 * s}" ${FONT} font-weight="700" font-size="${40 * s}" fill="${C.teal}">atrativo agora.</text>
<text x="${px}" y="${356 * s}" ${FONT} font-weight="400" font-size="${22 * s}" fill="${C.muted}">Situação agora · melhor horário · visita responsável</text>
${chips(w - px - 250 * s, 112 * s, 250 * s, 62 * s, 22 * s)}`);
}

// Peça comercial: moldura TrioVia + captura real recortada, sem alterar a captura.
async function promo({ w, h, kicker, lines, sub, shot, shotW, foot, fit = true, cropTop = 0 }) {
  const px = Math.round(w * 0.07);
  const fs = Math.round(w * 0.066);
  const top = Math.round(h * 0.055);
  const titleY = top + Math.round(w * 0.2);
  const subY = titleY + lines.length * fs * 1.12 + fs * 0.15;
  const meta = await sharp(join(ROOT, shot)).metadata();
  const cut = Math.round(meta.height * cropTop);
  const srcH = meta.height - cut;
  const footH = Math.round(w * 0.1);
  const sy = Math.round(subY + fs * 0.9);
  const availH = h - footH - Math.round(w * 0.06) - sy;
  // Captura de tablet cabe inteira (reduz a largura); de celular, corta embaixo.
  let sw = Math.round(shotW * w);
  if (fit && (sw * srcH) / meta.width > availH) sw = Math.floor((availH * meta.width) / srcH);
  const ch = Math.min(Math.round((sw * srcH) / meta.width), availH);
  const sx = Math.round((w - sw) / 2);
  const base = svg(w, h, `<rect width="${w}" height="${h}" fill="${C.alabaster}"/>
${bar(w, Math.round(w * 0.012))}
${mark(px, top, w * 0.085)}
<text x="${px + w * 0.105}" y="${top + w * 0.057}" ${FONT} font-weight="700" font-size="${w * 0.04}" fill="${C.mineral}">Jalapão Monitor</text>
${label(px, titleY - fs * 1.35, kicker, w * 0.022)}
${lines.map((l, i) => `<text x="${px}" y="${titleY + i * fs * 1.12}" ${FONT} font-weight="700" font-size="${fs}" fill="${C.mineral}">${l}</text>`).join('')}
<text x="${px}" y="${subY}" ${FONT} font-weight="400" font-size="${w * 0.03}" fill="${C.muted}">${sub}</text>
<rect x="${sx + 10}" y="${sy + 10}" width="${sw}" height="${ch}" fill="${C.mineral}"/>
<rect x="${sx - 3}" y="${sy - 3}" width="${sw + 6}" height="${ch + 6}" fill="${C.mineral}"/>
<rect y="${h - footH}" width="${w}" height="${footH}" fill="${C.tealDeep}"/>
<text x="${px}" y="${h - footH / 2 + w * 0.009}" ${FONT} font-weight="600" font-size="${w * 0.026}" fill="${C.alabaster}">${foot}</text>
<text x="${w - px}" y="${h - footH / 2 + w * 0.009}" text-anchor="end" ${FONT} font-weight="600" font-size="${w * 0.026}" fill="${C.quartz}">TrioVia</text>`);
  const shotBuf = await sharp(join(ROOT, shot))
    .extract({ left: 0, top: cut, width: meta.width, height: srcH })
    .resize({ width: sw })
    .extract({ left: 0, top: 0, width: sw, height: ch })
    .png()
    .toBuffer();
  return sharp(Buffer.from(base)).composite([{ input: shotBuf, left: sx, top: sy }]).png({ compressionLevel: 9 }).toBuffer();
}

const png = (s, w, h) => sharp(Buffer.from(s)).resize(w, h).png({ compressionLevel: 9 }).toBuffer();

const iconSquare = (n) => svg(n, n, `<g transform="scale(${n / 64})">${markInner}</g>`);
const iconMaskable = (n) =>
  svg(n, n, `<rect width="${n}" height="${n}" fill="${C.teal}"/><g transform="translate(${n * 0.16} ${n * 0.16}) scale(${(n * 0.68) / 64})">${glyphInner}</g>`);

const FOOT = 'Captura real do produto, a mesma publicada em /participar';
const OUT = {
  'docs/brand/play/feature-graphic-1024x500.png': () => png(touristCard(1024, 500), 1024, 500),
  'hub/public/og-atrativos.png': () => png(touristCard(1200, 630), 1200, 630),
  'web/icons/icon-192.png': () => png(iconSquare(192), 192, 192),
  'web/icons/icon-512.png': () => png(iconSquare(512), 512, 512),
  'web/icons/icon-maskable-512.png': () => png(iconMaskable(512), 512, 512),
  'docs/brand/comerciais/operador-fervedouro-1080x1080.png': () =>
    promo({ w: 1080, h: 1080, kicker: 'PARA QUEM OPERA O ATRATIVO', lines: ['Fila, reserva e caixa', 'no mesmo tablet.'], sub: 'Funciona sem sinal e sincroniza quando a internet volta.', shot: 'hub/public/captacao/09_fervedouro_tablet.webp', shotW: 0.86, foot: FOOT }),
  'docs/brand/comerciais/operador-restaurante-1080x1080.png': () =>
    promo({ w: 1080, h: 1080, kicker: 'POUSADA E RESTAURANTE', lines: ['Reserva e check-in', 'na mesma tela.'], sub: 'Do pedido ao fechamento do dia, com ou sem internet.', shot: 'hub/public/captacao/13_restaurante_reserva.webp', shotW: 0.86, foot: FOOT }),
  'docs/brand/comerciais/telao-1080x1080.png': () =>
    promo({ w: 1080, h: 1080, kicker: 'TELÃO DO TERRITÓRIO', lines: ['A fila visível para todos.'], sub: 'Ocupação de cada atrativo em uma tela de TV.', shot: 'hub/public/captacao/11_telao_recortado.webp', shotW: 0.86, foot: FOOT }),
  'docs/brand/comerciais/turista-story-1080x1920.png': () =>
    promo({ w: 1080, h: 1920, kicker: 'PARA QUEM VISITA', lines: ['Veja como está cada', 'atrativo agora.'], sub: 'Situação, melhor horário e visita responsável.', shot: 'hub/public/captacao/07_atrativos_celular.webp', shotW: 0.7, fit: false, cropTop: 0.1, foot: FOOT }),
  'docs/brand/comerciais/guia-story-1080x1920.png': () =>
    promo({ w: 1080, h: 1920, kicker: 'PARA GUIAS E AGÊNCIAS', lines: ['Maiores filas primeiro.'], sub: 'A visão do guia mostra onde há espera agora.', shot: 'hub/public/captacao/10_guia_celular.webp', shotW: 0.7, fit: false, cropTop: 0.1, foot: FOOT }),
};

let bad = 0;
for (const [rel, make] of Object.entries(OUT)) {
  const buf = await make();
  const path = join(ROOT, rel);
  const sha = createHash('sha256').update(buf).digest('hex');
  if (CHECK) {
    const same = existsSync(path) && createHash('sha256').update(readFileSync(path)).digest('hex') === sha;
    if (!same) { bad++; console.error(`DIFERE ${rel}`); }
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, buf);
  }
  console.log(`${sha}  ${rel}`);
}
if (bad) process.exit(1);

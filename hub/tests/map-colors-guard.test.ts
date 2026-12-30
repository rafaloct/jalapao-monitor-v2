import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Raiz do hub a partir do teste compilado (.next/test-dist/tests). */
const HUB_ROOT = path.resolve(__dirname, '../../..');

/**
 * Detecta cores literais soltas:
 * - hex CSS: #RGB, #RGBA, #RRGGBB, #RRGGBBAA
 * - funções literais: rgb(), rgba(), hsl(), hsla()
 */
const LOOSE_COLOR_RE =
  /(?<![0-9a-zA-Z_-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-fA-F])|\b(?:rgba?|hsla?)\s*\([^)]*\)/gi;

/** Linha de comentário (//, /* ou continuação JSDoc *). */
const COMMENT_LINE_RE = /^\s*(?:\/\/|\/\*|\*)/;

/**
 * Referência explícita à issue #268 em comentário JSDoc de TerritoryMapInner.tsx
 * (`hub/src/lib/fila-i18n.ts`, #268). Não abre brecha para hex real em comentários
 * nem para #268 em código.
 */
function isIssue268CommentRef(line: string, matchIndex: number, literal: string): boolean {
  if (literal !== '#268' || !COMMENT_LINE_RE.test(line)) {
    return false;
  }
  const before = line.slice(0, matchIndex);
  const after = line.slice(matchIndex + literal.length);
  return /,\s*$/.test(before) && /^\)/.test(after);
}

interface ColorOccurrence {
  literal: string;
  line: number;
}

function scanLooseColors(source: string): ColorOccurrence[] {
  const occurrences: ColorOccurrence[] = [];
  const lines = source.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    LOOSE_COLOR_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = LOOSE_COLOR_RE.exec(line)) !== null) {
      const literal = match[0];
      if (isIssue268CommentRef(line, match.index, literal)) {
        continue;
      }
      occurrences.push({ literal, line: i + 1 });
    }
  }

  return occurrences;
}

interface AllowlistEntry {
  /** Literal exato permitido (case-sensitive). */
  literal: string;
  /** Contagem exata esperada no arquivo; divergência para mais ou menos falha. */
  count: number;
  /** Motivo registrado para manter a exceção. */
  reason: string;
}

interface GuardTarget {
  file: string;
  allowlist: readonly AllowlistEntry[];
}

function validateFileColors(file: string, source: string, allowlist: readonly AllowlistEntry[]): string[] {
  const occurrences = scanLooseColors(source);
  const foundByLiteral = new Map<string, number[]>();

  for (const occ of occurrences) {
    const list = foundByLiteral.get(occ.literal);
    if (list) {
      list.push(occ.line);
    } else {
      foundByLiteral.set(occ.literal, [occ.line]);
    }
  }

  const allowedByLiteral = new Map<string, AllowlistEntry>();
  for (const entry of allowlist) {
    allowedByLiteral.set(entry.literal, entry);
  }

  const errors: string[] = [];

  for (const [literal, lines] of Array.from(foundByLiteral.entries())) {
    const entry = allowedByLiteral.get(literal);
    if (!entry) {
      errors.push(
        `${file}: cor solta não permitida ${JSON.stringify(literal)} (linha(s) ${lines.join(', ')})`,
      );
      continue;
    }
    if (lines.length !== entry.count) {
      errors.push(
        `${file}: contagem divergente para ${JSON.stringify(literal)} — esperado ${entry.count}, encontrado ${lines.length} (linha(s) ${lines.join(', ')})`,
      );
    }
  }

  for (const entry of allowlist) {
    if (!foundByLiteral.has(entry.literal)) {
      errors.push(
        `${file}: allowlist obsoleta para ${JSON.stringify(entry.literal)} (esperado ${entry.count}, encontrado 0) — remova a exceção`,
      );
    }
  }

  return errors;
}

const MAP_COLOR_GUARD_TARGETS: readonly GuardTarget[] = [
  {
    file: 'src/components/atrativos/AtrativosMapa.tsx',
    allowlist: [],
  },
  {
    file: 'src/components/mapa/TerritoryMapInner.tsx',
    allowlist: [
      {
        literal: '#2ED598',
        count: 1,
        reason: 'contorno do PEJ em modo escuro — sem par na paleta TrioVia (T7)',
      },
      {
        literal: '#16a34a',
        count: 1,
        reason: 'preenchimento do PEJ em modo escuro — sem par na paleta TrioVia (T7)',
      },
      {
        literal: '#c9c9d1',
        count: 1,
        reason: 'estrada asfalto em modo escuro — sem par na paleta TrioVia (T7)',
      },
      {
        literal: '#d99a5b',
        count: 1,
        reason: 'estrada terra em modo escuro — sem par na paleta TrioVia (T7)',
      },
      {
        literal: '#f0c75e',
        count: 1,
        reason: 'estrada areia em modo escuro — sem par na paleta TrioVia (T7)',
      },
      {
        literal: '#a8a8a8',
        count: 1,
        reason: 'estrada padrão em modo escuro — sem par na paleta TrioVia (T7)',
      },
      {
        literal: '#e7e1dc',
        count: 1,
        reason: 'fundo neutro do marcador ilustrado — sem par na paleta TrioVia (T7)',
      },
      {
        literal: '#000',
        count: 1,
        reason: 'drop-shadow do marcador em modo escuro — sem par na paleta TrioVia (T7)',
      },
      {
        literal: 'rgba(0,0,0,.35)',
        count: 2,
        reason: 'box-shadow inline nos L.divIcon (illustratedIcon e hospitalityIcon) — sem par na paleta TrioVia (T7)',
      },
    ],
  },
];

describe('guarda de cores TrioVia nos componentes do mapa (T9)', () => {
  for (const target of MAP_COLOR_GUARD_TARGETS) {
    it(`${target.file} não tem cores soltas fora da allowlist exata`, () => {
      const source = readFileSync(path.join(HUB_ROOT, target.file), 'utf8');
      const errors = validateFileColors(target.file, source, target.allowlist);
      assert.deepEqual(errors, [], errors.join('\n'));
    });
  }

  it('scanner detecta hex, rgb/rgba/hsl/hsla, allowlist obsoleta e protege #268 só em comentário de issue', () => {
    const sample = [
      'const a = "#abc";',
      'const b = "#112233";',
      'const c = "#11223344";',
      'const d = "rgb(1, 2, 3)";',
      'const e = "rgba(1, 2, 3, 0.5)";',
      'const f = "hsl(10, 20%, 30%)";',
      'const g = "hsla(10, 20%, 30%, 0.4)";',
      'const h = "#268";',
      '// comentário com hex real #fff',
      ' * Rótulos do mapa (`hub/src/lib/fila-i18n.ts`, #268).',
    ].join('\n');

    const found = scanLooseColors(sample).map((o) => o.literal);
    assert.deepEqual(found, [
      '#abc',
      '#112233',
      '#11223344',
      'rgb(1, 2, 3)',
      'rgba(1, 2, 3, 0.5)',
      'hsl(10, 20%, 30%)',
      'hsla(10, 20%, 30%, 0.4)',
      '#268',
      '#fff',
    ]);

    const staleErrors = validateFileColors('sample.tsx', 'const ok = TRIOVIA.mineral;', [
      { literal: '#000', count: 1, reason: 'obsoleta' },
    ]);
    assert.equal(staleErrors.length, 1);
    assert.match(staleErrors[0], /allowlist obsoleta/);
  });
});

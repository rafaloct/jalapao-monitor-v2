/**
 * Nenhum texto visível escrito direto no código das páginas públicas.
 *
 * Parte das rotas de `src/app` (menos a área interna, que é só em português),
 * segue os imports e examina a árvore sintática de cada `.tsx`. Componente
 * novo usado por uma página pública entra na varredura sozinho.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import ts from 'typescript';

const HUB_ROOT = path.resolve(__dirname, '../../..');
const SRC = path.join(HUB_ROOT, 'src');

/** Rotas internas: exigem login de gestão e são só em português. */
const INTERNAL = /^app\/(painel|pagamentos|api)\//;

/** Nomes próprios, marcas, siglas e rótulos técnicos: iguais em todo idioma. */
const PROPER_NAMES = [
  'Jalapão Monitor',
  'Jalapão',
  'Rafael Luciano da Silva',
  'Rubens de Camargo Vianna Filho',
  'avisos.inmet.gov.br',
  'Tocantins',
  'TrioVia',
  'NERUDS/UFT',
  'NERUDS',
  'FAPT',
  'SEPLAN',
  'CNPJ',
  'CARTO',
  'OpenStreetMap',
];

/** Atributos lidos pela pessoa (tela ou leitor de tela). */
const TEXT_ATTRS = new Set([
  'alt', 'aria-description', 'aria-label', 'aria-roledescription', 'aria-valuetext', 'caption', 'empty',
  'hint', 'label', 'placeholder', 'sublabel', 'text', 'title', 'unit',
]);
/** Campos de metadados da página. */
const META_KEYS = new Set(['title', 'description', 'default', 'template', 'alt', 'siteName']);

function strip(text: string): string {
  // Rotas e HTML de atribuição não são texto de tela.
  let out = text.replace(/<[^>]*>?/g, ' ').replace(/(^|\s)\/[\w?=/-]+/g, ' ').replace(/&[a-z]+;/g, ' ');
  for (const name of PROPER_NAMES) out = out.split(name).join(' ');
  return out.replace(/\s+/g, ' ').trim();
}
/** Há palavra de verdade? Unidades e siglas curtas ("km", "min", "UV") passam. */
const hasWords = (text: string) => /[A-Za-zÀ-ÿ]{4,}/.test(strip(text)) || /[A-Za-zÀ-ÿ]{2,}\s+[A-Za-zÀ-ÿ]{2,}/.test(strip(text));
/** Frase com cara de português em qualquer literal, mesmo fora do JSX. */
const looksPortuguese = (text: string) =>
  /\s/.test(strip(text)) &&
  (/[ãõçáéíóúâêôà]/i.test(strip(text)) || /\b(não|para|com|uma?|dos?|das?|sem|agora|hoje)\b/i.test(strip(text)));

export interface Finding {
  line: number;
  kind: string;
  text: string;
}

export function findHardcoded(source: string, fileName = 'x.tsx'): Finding[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: Finding[] = [];
  const add = (node: ts.Node, kind: string, text: string) =>
    out.push({
      line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
      kind,
      text: text.replace(/\s+/g, ' ').trim().slice(0, 90),
    });

  const literalText = (node: ts.Node): string | null => {
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isTemplateExpression(node)) {
      return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' … ');
    }
    return null;
  };

  /** Literais que viram texto: atravessa `cond ? a : b`, `a && b`, `a ?? b`, `(a)`. */
  const rendered = (node: ts.Expression | undefined, kind: string): void => {
    if (!node) return;
    const text = literalText(node);
    if (text !== null) {
      if (hasWords(text)) add(node, kind, text);
    } else if (ts.isConditionalExpression(node)) {
      rendered(node.whenTrue, kind);
      rendered(node.whenFalse, kind);
    } else if (ts.isBinaryExpression(node)) {
      if (node.operatorToken.kind === ts.SyntaxKind.PlusToken || node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || node.operatorToken.kind === ts.SyntaxKind.BarBarToken) rendered(node.left, kind);
      rendered(node.right, kind);
    } else if (ts.isParenthesizedExpression(node)) rendered(node.expression, kind);
  };

  const seen = new Set<ts.Node>();
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isJsxText(node) && hasWords(node.text)) add(node, 'texto', node.text);
    if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) rendered(node.expression, 'texto');
    if (ts.isJsxAttribute(node) && TEXT_ATTRS.has(node.name.getText(sf)) && node.initializer) {
      const init = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      rendered(init as ts.Expression, `atributo ${node.name.getText(sf)}`);
    }
    if (ts.isPropertyAssignment(node) && META_KEYS.has(node.name.getText(sf).replace(/['"]/g, ''))) {
      rendered(node.initializer, 'metadado');
    }
    const text = literalText(node);
    if (text !== null && !seen.has(node) && looksPortuguese(text)) add(node, 'literal em português', text);
    seen.add(node);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  // Um mesmo literal pode cair em duas regras: fica uma linha só.
  return out.filter((f, i) => out.findIndex((g) => g.line === f.line && g.text === f.text) === i);
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  return [`${base}.tsx`, path.join(base, 'index.tsx'), base].find((f) => f.endsWith('.tsx') && existsSync(f)) ?? null;
}

function publicSurface(): string[] {
  const entries = readdirSync(path.join(SRC, 'app'), { recursive: true })
    .map((f) => `app/${String(f)}`)
    .filter((f) => /\/(page|layout|error|not-found|loading|global-error|template)\.tsx$/.test(f) && !INTERNAL.test(f))
    .map((f) => path.join(SRC, f));
  const files = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    const source = readFileSync(file, 'utf8');
    for (const m of Array.from(source.matchAll(/(?:from\s+|import\(\s*|import\s+)['"]([^'"]+)['"]/g))) {
      const next = resolveImport(file, m[1]);
      if (next) queue.push(next);
    }
  }
  return Array.from(files).sort();
}

describe('páginas públicas sem texto fixo no código', () => {
  const files = publicSurface();
  const rel = files.map((f) => path.relative(SRC, f));

  it('a varredura alcança todas as superfícies públicas', () => {
    for (const f of [
      'app/page.tsx', 'app/layout.tsx', 'app/guia/page.tsx', 'app/baixar/page.tsx', 'app/login/page.tsx',
      'app/participar/page.tsx', 'app/cadastro-atrativo/page.tsx', 'app/conta/[token]/page.tsx',
      'app/fila/page.tsx', 'app/fila/[token]/page.tsx', 'app/tv/page.tsx', 'app/atrativos/page.tsx',
      'app/atrativos/[id]/page.tsx', 'app/atrativos/error.tsx', 'app/atrativos/offline/page.tsx',
      'components/mapa/TerritoryMapInner.tsx', 'components/atrativos/ClimaViajante.tsx',
      'components/atrativos/LuzDoDia.tsx', 'components/atrativos/HospedagemListClient.tsx',
      'components/InstitutionalFooter.tsx', 'components/BrandLogos.tsx', 'components/tv/TvScenes.tsx',
    ]) {
      assert.ok(rel.includes(f), f);
    }
    assert.ok(!rel.some((f) => INTERNAL.test(f)));
  });

  it('nenhum texto, atributo ou metadado fora dos dicionários', () => {
    const found = files.flatMap((f) =>
      findHardcoded(readFileSync(f, 'utf8'), f).map(
        (x) => `${path.relative(HUB_ROOT, f)}:${x.line} [${x.kind}] ${x.text}`,
      ),
    );
    assert.deepEqual(found, [], `mova para o dicionário *_I18N (PT, EN e ES):\n${found.join('\n')}`);
  });
});

describe('o detector funciona', () => {
  const hit = (code: string) => findHardcoded(code).length > 0;
  it('pega texto, atributo, ramo de condição, template, metadado e mensagem de erro', () => {
    assert.ok(hit('const A = () => <p>Carregando camada…</p>;'));
    assert.ok(hit('const A = () => <p>Loading layers</p>;'));
    assert.ok(hit('const A = () => <img alt="Foto da duna" />;'));
    assert.ok(hit('const A = () => <button aria-label="Close" />;'));
    assert.ok(hit("const A = () => <p>{x ? 'Aberto' : t.closed}</p>;"));
    assert.ok(hit('const A = () => <p>{`Fila: ${n}`}</p>;'));
    assert.ok(hit("export const metadata = { title: 'Sem conexão' };"));
    assert.ok(hit("setError('Não foi possível entrar.');"));
  });
  it('não acusa código, classe, rota, unidade nem nome próprio', () => {
    for (const code of [
      'const A = () => <p className="text-sm font-bold">{t.title}</p>;',
      'const A = () => <a href="/atrativos">{t.link} · {km} km</a>;',
      'const A = () => <strong>Jalapão Monitor</strong>;',
      "if (status === 'sem_registro') go('/fila');",
      'const A = () => <p>{dia.minima}°–{dia.maxima}° · {min} min</p>;',
      '// Comentário em português não é texto de tela.\nconst a = 1;',
    ]) {
      assert.deepEqual(findHardcoded(code), [], code);
    }
  });
});

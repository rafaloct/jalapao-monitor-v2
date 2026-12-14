/**
 * Acesso ao painel da coordenação (/painel) e ao proxy de leitura /api/pb.
 *
 * Matriz de acesso (docs/security/ACCESS_MATRIX.md): o dashboard do Hub é
 * de gerente/gestor, coordenador e admin. O painel lê o PocketBase pelo
 * navegador; com login, essas leituras passam pelo proxy /api/pb com o
 * token de quem está logado — pré-requisito para fechar a leitura anônima.
 *
 * Puro e sem Node (roda no middleware edge e nos testes).
 */
import { decodeSession, isSessionExpired, type SessionPayload } from './auth';

export const PAINEL_ROLES: ReadonlySet<string> = new Set(['gestor', 'gerente', 'coordenador', 'admin']);

export type PainelAccess =
  | { kind: 'ok'; session: SessionPayload }
  | { kind: 'login' }
  | { kind: 'papel' };

export function painelAccess(rawCookie: string | null | undefined, nowS: number): PainelAccess {
  const session = decodeSession(rawCookie);
  if (!session || isSessionExpired(session, nowS)) return { kind: 'login' };
  if (!session.model.role || !PAINEL_ROLES.has(session.model.role)) return { kind: 'papel' };
  return { kind: 'ok', session };
}

/**
 * Caminho no PocketBase para o proxy, ou null se não for uma leitura de
 * registros. Só `api/collections/<nome>/records[/<id>]`; nada de admin,
 * auth, arquivos de backup ou outras rotas.
 */
export function proxyTargetPath(segments: readonly string[], search: string): string | null {
  const path = segments.join('/');
  if (!/^api\/collections\/[a-z][a-z0-9_]{0,62}\/records(\/[a-z0-9]{1,30})?$/.test(path)) return null;
  if (/^api\/collections\/_/.test(path)) return null;
  const q = search && search !== '?' ? (search.startsWith('?') ? search : `?${search}`) : '';
  return `/${path}${q}`;
}

/** No navegador, dentro do painel, reescreve chamadas ao PocketBase para o proxy. */
export function rewriteForPainel(url: string, pbUrl: string, origin: string, pathname: string): string {
  if (!pathname.startsWith('/painel')) return url;
  const base = pbUrl.replace(/\/$/, '');
  if (!url.startsWith(`${base}/api/collections/`)) return url;
  return `${origin}/api/pb${url.slice(base.length)}`;
}

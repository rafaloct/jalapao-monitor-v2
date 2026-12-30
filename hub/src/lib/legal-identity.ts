/**
 * Identidade legal e rotas canônicas de privacidade/termos do app do
 * turista (#268).
 *
 * As páginas vivem dentro do escopo do TWA (`/atrativos/...`) para abrir
 * no app, sem barra de endereço, e herdar cabeçalho/rodapé de atrativos.
 * As rotas antigas na raiz (`/privacidade`, `/termos`) — já divulgadas,
 * inclusive na ficha da Play Store — redirecionam permanentemente para as
 * canônicas (ver `redirects()` em `hub/next.config.mjs`, que duplica os
 * caminhos por ser JS puro; manter os dois em sincronia).
 *
 * Responsável pela plataforma: TrioVia. A UFT/NERUDS é parceira de
 * pesquisa do projeto Jalapão Monitor, não a operadora da plataforma.
 */
export const PRIVACY_PATH = '/atrativos/privacidade';
export const TERMS_PATH = '/atrativos/termos';

export const LEGACY_PRIVACY_PATH = '/privacidade';
export const LEGACY_TERMS_PATH = '/termos';

export const TRIOVIA_LEGAL_NAME = 'ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA';
export const TRIOVIA_CNPJ = '70.750.195/0001-72';
export const RESEARCH_PARTNER = 'UFT/NERUDS';

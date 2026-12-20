/**
 * WA-1 — configuração da ponte do WhatsApp, lida do ambiente do servidor.
 *
 * Sem TODAS as variáveis, a rota responde 404 (ponte desligada), como a
 * `PUSH_DISPATCH_SECRET`. Nenhuma tem prefixo NEXT_PUBLIC_: nada disso vai
 * para o navegador. Valores nunca aparecem em log.
 */

export interface WhatsappBridgeEnv {
  secret: string;
  chatwootUrl: string;
  botToken: string;
  accountId: string;
  inboxId: string;
}

export function whatsappBridgeEnv(env: NodeJS.ProcessEnv): WhatsappBridgeEnv | null {
  const secret = env.WHATSAPP_BRIDGE_SECRET?.trim() ?? '';
  const chatwootUrl = env.CHATWOOT_URL?.trim() ?? '';
  const botToken = env.CHATWOOT_BOT_TOKEN?.trim() ?? '';
  const accountId = env.CHATWOOT_ACCOUNT_ID?.trim() ?? '';
  const inboxId = env.CHATWOOT_INBOX_ID?.trim() ?? '';
  // Segredo curto é fácil de adivinhar: exige pelo menos 32 caracteres.
  if (secret.length < 32 || !/^https:\/\//.test(chatwootUrl) || !botToken || !accountId || !inboxId) {
    return null;
  }
  return { secret, chatwootUrl, botToken, accountId, inboxId };
}

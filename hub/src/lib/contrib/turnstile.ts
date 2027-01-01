/** Cloudflare Turnstile (D4): verificação anti-robô sem login. */
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const TURNSTILE_TIMEOUT_MS = 5000;

export async function verifyTurnstile(
  token: string,
  ip: string | null,
  secret: string,
  fetcher: Fetcher = (u, i) => fetch(u, i),
  timeoutMs: number = TURNSTILE_TIMEOUT_MS,
): Promise<boolean> {
  if (!token || token.length > 4096) return false;
  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set('remoteip', ip);
  try {
    const res = await fetcher(VERIFY, {
      method: 'POST',
      body: form,
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { success?: boolean };
    return body.success === true;
  } catch {
    return false;
  }
}

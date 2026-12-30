/**
 * Contato público de privacidade/termos do app do turista (#268).
 *
 * A Play exige canal de exclusão/LGPD alcançável na política. O padrão é o
 * e-mail público já usado em /participar; `PRIVACY_CONTACT_EMAIL` válida no
 * serviço sobrescreve sem precisar de novo deploy de código.
 */
export const DEFAULT_PRIVACY_CONTACT_EMAIL = 'adm@triovia.org';

export function privacyContactEmail(raw: string | undefined = process.env.PRIVACY_CONTACT_EMAIL): string {
  const value = (raw ?? '').trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)
    ? value
    : DEFAULT_PRIVACY_CONTACT_EMAIL;
}

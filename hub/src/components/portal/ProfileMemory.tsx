'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { interpolate } from '@/lib/atrativos-i18n';
import { SITE_I18N } from '@/lib/site-i18n';
import { PROFILE_STORAGE_KEY, parseStoredProfile, type PortalProfile } from '@/lib/portal';

/** "Continuar como …": lembra o último perfil, mas nunca redireciona sozinho. */
export function ContinueAs() {
  const t = SITE_I18N[useAtrativosLang().lang].portal;
  const [profile, setProfile] = useState<PortalProfile | null>(null);
  useEffect(() => {
    try {
      setProfile(parseStoredProfile(window.localStorage.getItem(PROFILE_STORAGE_KEY)));
    } catch {
      // armazenamento bloqueado (modo privado): sem lembrança, sem erro
    }
  }, []);
  if (!profile) return null;
  return (
    <p className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-jalapao-border bg-jalapao-surface px-4 py-3 text-sm">
      <span className="text-jalapao-textMuted">{t.lastTime}</span>
      <strong className="text-jalapao-text">{t.profiles[profile.id].short}</strong>
      <Link
        href={profile.primary.href}
        className="ml-auto inline-flex min-h-[44px] items-center rounded-full bg-jalapao-primaryDeep px-4 font-semibold text-white"
      >
        {interpolate(t.continueTo, { label: t.profiles[profile.id].primary })}
      </Link>
    </p>
  );
}

/** Link de perfil que guarda a escolha para a próxima visita. */
export function ProfileLink({
  profileId,
  href,
  className,
  children,
}: {
  profileId: string;
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() => {
        try {
          window.localStorage.setItem(PROFILE_STORAGE_KEY, profileId);
        } catch {
          // sem armazenamento: o link funciona do mesmo jeito
        }
      }}
    >
      {children}
    </Link>
  );
}

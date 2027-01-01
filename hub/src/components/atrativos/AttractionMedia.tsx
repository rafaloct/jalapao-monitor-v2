/**
 * Foto do atrativo, ou ícone sobre gradiente terroso, ou só o gradiente.
 * Componente de servidor (sem JS no cliente).
 */

import type { AttractionVisual } from '@/lib/public-attractions';
import type { PlaceType } from '@/lib/types';

const GRADIENT: Partial<Record<PlaceType, string>> = {
  fervedouro: 'from-[#006064] via-[#00838F] to-[#4DB6AC]',
  cachoeira: 'from-[#1B5E20] via-[#2E7D32] to-[#00838F]',
  praia_fluvial: 'from-[#9C4A1E] via-[#D87D4A] to-[#00ACC1]',
  atrativo_cultural: 'from-[#7A3A12] via-[#9C4A1E] to-[#D87D4A]',
  fazenda: 'from-[#5D4037] via-[#8D6E63] to-[#D87D4A]',
  chacaras: 'from-[#5D4037] via-[#8D6E63] to-[#D87D4A]',
};

export function AttractionMedia({
  visual,
  type,
  alt,
  className = '',
  priority = false,
}: {
  visual: AttractionVisual;
  type: PlaceType;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  if (visual.kind === 'photo') {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- foto externa do PocketBase com thumb sob demanda
      <img
        src={visual.url}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }
  const gradient = GRADIENT[type] ?? 'from-[#9C4A1E] to-[#D87D4A]';
  return (
    <div
      className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${gradient} ${className}`}
      role="img"
      aria-label={alt}
    >
      {visual.kind === 'icon' && (
        // eslint-disable-next-line @next/next/no-img-element -- SVG estático local do pacote de mídia
        <img src={visual.url} alt="" aria-hidden="true" className="h-1/2 max-h-32 w-auto opacity-90 drop-shadow" />
      )}
    </div>
  );
}

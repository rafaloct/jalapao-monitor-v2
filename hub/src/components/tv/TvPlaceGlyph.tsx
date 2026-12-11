'use client';

/* eslint-disable @next/next/no-img-element -- SVG estático de /public e foto do PocketBase; sem otimização do next/image no kiosk */
import { PlaceIcon } from '@/components/PlaceIcon';
import { placeIconUrl } from '@/lib/place-media';

const SIZES = {
  md: 'w-14 h-14 rounded-2xl',
  lg: 'w-24 h-24 rounded-3xl',
} as const;

/** Ícone próprio do atrativo (pacote de mídia) ou, sem ele, o ícone do tipo. */
export function TvPlaceGlyph({
  place,
  size = 'md',
}: {
  place: { id: string; type: string };
  size?: keyof typeof SIZES;
}) {
  const icon = placeIconUrl(place.id);
  if (icon) {
    return (
      <img
        src={icon}
        alt=""
        aria-hidden="true"
        className={`${SIZES[size]} shrink-0 object-cover ring-1 ring-white/10`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${SIZES[size]} shrink-0 grid place-items-center bg-[#241D19] ring-1 ring-[#3B322C] text-[#E8925C]`}
    >
      <PlaceIcon type={place.type} className={size === 'lg' ? 'w-12 h-12' : 'w-7 h-7'} />
    </span>
  );
}

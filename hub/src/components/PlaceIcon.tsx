import {
  Waves,
  Droplets,
  Umbrella,
  ShieldCheck,
  Utensils,
  BedDouble,
  Tractor,
  Trees,
  Store,
  Landmark,
  MapPin,
} from 'lucide-react';
import type { PlaceType } from '@/lib/types';

interface PlaceIconProps {
  type: PlaceType | string;
  className?: string;
}

export function PlaceIcon({ type, className = 'w-4 h-4' }: PlaceIconProps) {
  switch (type) {
    case 'fervedouro':
      return <Waves className={className} aria-hidden="true" />;
    case 'cachoeira':
      return <Droplets className={className} aria-hidden="true" />;
    case 'praia_fluvial':
      return <Umbrella className={className} aria-hidden="true" />;
    case 'barreira_controle':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'restaurante':
      return <Utensils className={className} aria-hidden="true" />;
    case 'pousada':
      return <BedDouble className={className} aria-hidden="true" />;
    case 'fazenda':
      return <Tractor className={className} aria-hidden="true" />;
    case 'chacaras':
      return <Trees className={className} aria-hidden="true" />;
    case 'loja':
      return <Store className={className} aria-hidden="true" />;
    case 'atrativo_cultural':
      return <Landmark className={className} aria-hidden="true" />;
    default:
      return <MapPin className={className} aria-hidden="true" />;
  }
}

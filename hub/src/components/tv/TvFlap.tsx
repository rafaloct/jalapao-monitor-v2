'use client';

/**
 * Plaquetas de painel de aeroporto (split-flap). Cada caractere é uma placa
 * escura com o vinco horizontal no meio; quando o valor muda, a placa vira.
 * `key` pelo valor reinicia a animação só de quem mudou.
 */

const TILE =
  'relative inline-flex items-center justify-center overflow-hidden rounded-[6px] ' +
  'bg-gradient-to-b from-[#232428] via-[#1A1B1E] to-[#121315] ' +
  'shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_2px_0_rgba(0,0,0,.6)] ' +
  'motion-safe:animate-[tvflap_.45s_cubic-bezier(.2,.7,.3,1)_both]';

function Crease() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-black/70"
    />
  );
}

/** Número em plaquetas, com zeros à esquerda até `minDigits`. */
export function FlapDigits({
  value,
  minDigits = 2,
  tone = 'text-[#F4F1EA]',
  size = 'md',
  delayMs = 0,
}: {
  value: number;
  minDigits?: number;
  tone?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  delayMs?: number;
}) {
  const s = String(Math.max(0, Math.round(value))).padStart(minDigits, '0');
  const dims = {
    sm: 'w-[30px] h-[42px] text-[28px]',
    md: 'w-[40px] h-[56px] text-[38px]',
    lg: 'w-[56px] h-[78px] text-[56px]',
    xl: 'w-[72px] h-[100px] text-[74px]',
  }[size];
  return (
    <span className="inline-flex gap-[4px]" aria-label={String(value)} role="img">
      {s.split('').map((ch, i) => (
        <span
          key={`${i}-${ch}`}
          className={`${TILE} ${dims} font-bold tabular-nums leading-none ${tone}`}
          style={{ animationDelay: `${delayMs + i * 60}ms` }}
          aria-hidden="true"
        >
          {ch}
          <Crease />
        </span>
      ))}
    </span>
  );
}

/** Palavra em uma placa larga (situação: LIVRE / MOVIMENTADO / LOTADO). */
export function FlapWord({
  text,
  tone,
  delayMs = 0,
  className = '',
}: {
  text: string;
  tone: string;
  delayMs?: number;
  className?: string;
}) {
  return (
    <span
      key={text}
      className={`${TILE} h-[50px] px-3 text-[20px] font-extrabold uppercase tracking-[0.08em] ${tone} ${className}`}
      style={{ animationDelay: `${delayMs}ms` }}
    >
      {text}
      <Crease />
    </span>
  );
}

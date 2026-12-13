import Link from 'next/link';

/**
 * Aviso neutro: vale tanto para id inexistente quanto para local sem
 * publicação autorizada (governança comunitária). Não revela qual é o caso.
 */
export default function AtrativoNaoEncontrado() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
      <h1 className="font-display text-3xl font-bold text-jalapao-text">Página não disponível</h1>
      <p className="mt-3 text-base text-jalapao-textMuted">
        Este atrativo não tem página pública no momento.
      </p>
      <Link href="/atrativos" className="btn-primary mt-6">
        Ver todos os atrativos
      </Link>
    </div>
  );
}

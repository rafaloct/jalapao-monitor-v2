import { notFound } from 'next/navigation';
import QueueStatusClient from '@/components/fila/QueueStatusClient';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { isValidQueueToken } from '@/lib/queue-position';

/**
 * Página pública `/fila/<queue_token>` — QR impresso no ticket (QUEUE-01).
 * Shell estático mínimo; a posição chega via polling na API (Wi-Fi do
 * atrativo tolera 15–30 s sem WebSocket dedicado).
 */
export default function FilaTokenPage({
  params,
}: {
  params: { token: string };
}) {
  const token = decodeURIComponent(params.token ?? '').trim();
  if (!isValidQueueToken(token)) notFound();

  return (
    <>
      <QueueStatusClient lookup={{ kind: 'token', token }} />
      <InstitutionalFooter variant="compact" showTeam={false} />
    </>
  );
}

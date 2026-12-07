"""Entry point Functions Framework — Cloud Function gen2 `ingest_idempotente`.

HTTP function recebendo o envelope de push da subscription
`jalapao-ingest-push` (push_config com OIDC `sa-ingest`). O modelo push —
em vez de event trigger Eventarc — permite declarar `dead_letter_policy`
e `enable_message_ordering` explicitamente na subscription no Terraform.

Ack semantics: 200 = ack (inclusive veneno terminal); 500 = nack → retry
→ DLQ apos max_delivery_attempts=5.
"""

import functions_framework

from ingest_idempotente import handle_push


@functions_framework.http
def ingest_idempotente(request):
    body = request.get_json(silent=True) or {}
    result, status = handle_push(body)
    return (result, status)

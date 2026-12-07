"""Entry point Functions Framework — Cloud Function gen2 `monitor_delta`.

HTTP function invocada semanalmente pelo Cloud Scheduler
`jalapao-normative-watch-weekly` (http_target + OIDC `sa-monitor`).
"""

import functions_framework

from monitor_delta import run_http


@functions_framework.http
def monitor_delta(request):
    return (run_http(request), 200)

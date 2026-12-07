#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"
compose exec -T frontend node -e "fetch('http://api:8000/api/v1/status',{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
compose exec -T api python -c "from urllib.request import urlopen; exit(0 if urlopen('http://127.0.0.1:8000/health/ready',timeout=3).status == 200 else 1)"
compose exec -T api python -c "from app.config import Settings; import redis; s=Settings.from_environment(); c=redis.Redis.from_url(s.redis_url, socket_connect_timeout=3); c.ping()"
compose exec -T api python -c "from app.celery_app import celery; c=celery.connection_for_read(); c.ensure_connection(max_retries=0); c.release()"
compose exec -T worker celery -A app.celery_app.celery inspect ping --timeout=3 >/dev/null
echo "Frontend-to-API, API readiness, Redis, RabbitMQ, and Celery worker checks passed."
#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"
compose exec -T api python -c 'import json,os,urllib.request; issuer=os.environ["SUPABASE_JWT_ISSUER"].rstrip("/"); data=json.load(urllib.request.urlopen(issuer+"/.well-known/jwks.json",timeout=8)); assert isinstance(data.get("keys"),list)'
compose exec -T frontend node -e "fetch(process.env.NEXT_PUBLIC_SUPABASE_URL,{method:'HEAD',signal:AbortSignal.timeout(8000)}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
compose exec -T caddy wget -q --spider --timeout=8 https://acme-staging-v02.api.letsencrypt.org/directory
echo "Authorized frontend/API and Caddy egress checks passed without sending user data or requesting a certificate."

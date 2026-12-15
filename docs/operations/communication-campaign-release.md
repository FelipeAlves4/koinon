# Communication Campaigns — Homologation Release Procedure

This runbook applies only after PR #24 is approved for rollout. It does not authorize production deployment, real WhatsApp sends, or a production migration.

## Homologation update

From the checked-out release commit on the homologation host, with the already provisioned HML secrets unchanged:

```bash
cd ~/Koinon
git fetch origin
git checkout --detach <APPROVED_RELEASE_SHA>
bash deploy/homologation/preflight.sh --mode build
bash deploy/homologation/up.sh
bash deploy/homologation/wa-lab.sh check
bash deploy/homologation/wa-lab.sh on
bash deploy/homologation/wa-lab.sh probe
bash deploy/homologation/wa-campaigns.sh check
bash deploy/homologation/wa-campaigns.sh on
bash deploy/homologation/wa-campaigns.sh status
```

`up.sh` applies only unrecorded migration files in lexical order, one transaction per file, and builds the versioned API and web images as needed. In this release the app/server actions changed, but `backend/` did not; the API code does not need a new build. The worker and scheduler use the approved backend image and the campaign operator refuses an incompatible backend tree. Preserve every existing volume. Verify UI/draft/authorization flags with `wa-campaigns.sh check` and `on`; the homologation authorization flag must remain `false`. The migration is `20261227120000_whatsapp_campaign_drafts.sql`; check the exact preceding migration records with `status.sh` before proceeding.

Post-update checks: log in with the synthetic/approved manager, open `/area/comunicacao?org=<ORG_UUID>`, save/edit a multi-recipient draft, and confirm that the UI says it was not queued. Do not enable authorization or use real recipients. The UI will be visible and draft-enabled; the dispatcher is active only for rows already created through authorized RPCs and remains guarded by pilot, consent, allowlist, outbound and worker flags.

## Disable and rollback

Immediate worker kill switch, without removing volumes:

```bash
bash deploy/homologation/wa-campaigns.sh off
bash deploy/homologation/wa-campaigns.sh status
```

This stops/removes only campaign worker, scheduler, broker and result backend containers; it does not remove database or other volumes. Keep WA-LAB independently active unless its own runbook authorizes disabling it.

For an application rollback, check out the previously approved SHA and run `bash deploy/homologation/up.sh`. The schema migration is additive and is intentionally left applied; do not hand-edit `hml_ops.state` or drop the draft table. The previous application ignores the additive fields. Disable authorization before rollback and keep the dispatch kill switch off until the previous SHA is verified. If a campaign is already processing, stop the worker first and inspect delivery history because an in-flight provider result can be uncertain. Never replay `resultado_incerto` automatically.

## Production is not authorized by this procedure

The production env example keeps UI, draft and authorization flags false. Production requires a separately approved deployment plan, backup, migration sequence review, pilot allowlist and kill-switch verification. No production credentials, migration, VPS command, pairing or outbound send is included here.

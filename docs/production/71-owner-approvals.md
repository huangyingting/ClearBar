# 71 - Owner approvals (2026-11-27)

The maintainer and owner (@huangyingting) approved the open decisions in
[#10](https://github.com/huangyingting/HelloInterview/issues/10) (managed AI)
and [#12](https://github.com/huangyingting/HelloInterview/issues/12)
(community), plus peer practice, in the working session of 2026-11-27. This
record states exactly what was approved so it can be reviewed and amended. It
covers the **invite-only private beta** only; a public launch needs a new
record.

## Managed AI (#10)

| Decision | Approved value |
|---|---|
| Provider and resource | Azure OpenAI resource `icsuaaije`, shared with the owner's ReadWise project |
| Model | Deployment `gpt-6.1-sol`, revision `gpt-6.1-sol-2026-09-29`, API version `2025-04-01-preview` |
| Authentication | Entra ID (`AZURE_OPENAI_AUTH=entra`). The operated service uses a service principal certificate or a managed identity with **Cognitive Services OpenAI User**; Azure CLI identities are for operators only |
| Prompt and input policy | `sandbox-ai-input-v2`: examiner, project and tutor v2 prompts; server-side quote verification; 64 KiB input bound; 4,000 output tokens |
| Consent wording | "Your saved answer, the exercise and its rubric are sent to Azure OpenAI (gpt-6.1-sol, Global Standard) to grade it. Content flagged by Microsoft's abuse monitoring may be reviewed by automated systems and authorized Microsoft staff. The studio keeps this request with your saved work and deletes it when you delete the work or your account." Each request still needs explicit acknowledgment |
| Operation weights | tutor 1, feedback 2, mock 2, project 3 units |
| Allowance and ceilings | 100 units per member per original-calendar month; global cost ceilings of US$2 per UTC day and US$20 per month; concurrency 2 globally and 1 per member; 5-minute maximum queue age. These ceilings bound **this application's** requests only. `icsuaaije` is shared with ReadWise, so its total spend (about US$6,100 in November 2026, mostly ReadWise text-to-speech and tokens) is outside these ceilings and is the owner's to budget. |
| Quality evidence | `/evaluation`: AI examiner at 92% within-one-step agreement and weighted kappa 0.68 on the seed set, plus a live end-to-end interview on 2026-11-27 |

**Completed on 2026-11-27 at the owner's request:**

- **Prices** come from the Azure Retail Prices API, meters
  `6.1-sol ShortCo Inp Std Gl` and `6.1-sol ShortCo Opt Std Gl` (Global
  Standard, short context, standard tier). Input costs US$2.00 per million
  tokens and output US$10.00 per million, configured as `2000000` and
  `10000000` micro-dollars. Cached-input discounts are not assumed, so costs
  are estimated conservatively, and the per-request ceiling (about US$0.17)
  fits within the daily cap. The earlier live tests used a placeholder
  US$1.25 input price, so their recorded costs understate input cost by about
  a third.
- **Operated identity.** The VM is in a different tenant from the AI resource,
  and a managed identity cannot obtain tokens across tenants. The operated
  identity is therefore a dedicated app registration, `interview-studio-ai`,
  (application ID `fce621cd-bb81-4337-8342-a5c1b380f0d9`) in the resource's
  tenant. It holds only **Cognitive Services OpenAI User**
  on `icsuaaije` and uses a certificate credential whose private key was
  generated on, and never left, the production VM
  (`/etc/interview-studio/ai-client.pem`, root-only; SHA-256 fingerprint
  `3B:D0:57:52:…:64:D9:BE`; expires 2027-11-27).
- **Data handling** was checked through ARM:
  - Key authentication is disabled (`disableLocalAuth=true`), so access is
    Entra-only.
  - The public endpoint is enabled, with a default network action of
    `Allow`.
  - Encryption uses Microsoft-managed keys.
  - The deployment uses content filter policy `ccfnone` (filters disabled).
  - Per [Microsoft's abuse monitoring documentation](https://learn.microsoft.com/azure/foundry/openai/concepts/abuse-monitoring),
    flagged prompts and completions may be reviewed by automated systems and
    authorized Microsoft staff. No modified abuse monitoring approval is
    recorded for this resource (ARM does not expose it),
    and it will become unavailable for models released on or after
    2026-11-01.

  The consent wording above states this.

**Owner follow-ups:** consider restricting network access to the VM's egress
address; re-enabling content filters is optional for this use case.

### Amendment of 2026-12-18: the core interview loop

The owner approved the core-loop changes in [#70](https://github.com/huangyingting/HelloInterview/issues/70)
in the working session of 2026-12-18. On the same day the owner moved managed
AI to a different resource and model. Together these replace five values in the
table above:

| Decision | Approved value |
|---|---|
| Provider and resource | Azure OpenAI resource `icsuaoaieus2` (East US 2, subscription `b99b5b7c-…`, tenant `cda45820-…`), replacing `icsuaaije`. The ceilings above bound only this application's requests on it. Key authentication is disabled. The deployment uses content filter policy `Microsoft.DefaultV2`, so filters are on. |
| Model and prices | Deployment `gpt-6-luna`, revision `gpt-6-luna-2026-09-22`, Global Standard, API version `2025-04-01-preview`. Retail meters `6-luna ShortCo Inp Std Gl` and `6-luna ShortCo Opt Std Gl` give US$0.10 per million input tokens and US$0.50 per million output tokens (`100000` and `500000` micro-dollars), 20 times cheaper than `gpt-6.1-sol`. |
| Prompt and input policy | `sandbox-ai-input-v3`: `managed-ai-interviewer-v1` asks mock-interview follow-ups, `managed-ai-examiner-v3` grades practice answers and whole interviews, and `managed-ai-project-v3` reviews projects; tutor stays v2. Server-side quote verification and the input and output bounds are unchanged. Snapshots retained under v1 or v2 are refused for reconciliation, never reinterpreted. |
| Consent | Acknowledged **once per mock interview at setup** for its follow-ups and its single grade, instead of on every turn. Practice feedback and project review still ask on each request. The notice now names both purposes: "Your saved answers, the exercise and its rubric are sent to Azure OpenAI (gpt-6-luna, Global Standard) to ask follow-up questions and to grade your work." The rest of the notice is unchanged. |
| Allowance | `sandbox-ai-usage-v2`: 200 units a month, with weights of 1 for tutor, feedback and mock calls and 2 for projects. A three-turn interview costs 3 units, down from 6. Global ceilings (US$2 a day, US$20 a month), concurrency and queue age are unchanged. Windows opened under v1 keep their limits until they end. |

The operated identity is a new app registration, `interview-studio-ai`
(application ID `4c56f0df-9854-4118-ac56-e462ac719890`), in the resource's
tenant. It holds only **Cognitive Services OpenAI User** on `icsuaoaieus2`. Its
certificate credential reuses the key pair generated on, and never moved off,
the production VM; only the public certificate is registered. The earlier
registration in the `icsuaaije` tenant is no longer used.

**Measured on the evaluation set (2026-12-19).** Every examiner judgement is
the median of three independent gradings; see
[#74](https://github.com/huangyingting/HelloInterview/issues/74) and `/evaluation`.
- One grading costs about US$0.0007; a three-sample judgement about US$0.002.
- A three-turn interview (two follow-ups and one grade) costs about US$0.003.
- The US$20 monthly ceiling therefore covers several thousand interviews, and
  per-member units are the binding limit.

A dispatch with no possible outcome after ten minutes is now settled at its
cost ceiling, so it no longer blocks a member
([#72](https://github.com/huangyingting/HelloInterview/issues/72)).

## Community and peer practice (#12)

| Decision | Approved value |
|---|---|
| Moderation staffing | During the invite-only private beta, the owner moderates through the existing MFA staff roles (reports, appeals, restrictions, spam triage) |
| Managed writing | `COMMUNITY_WRITES_ENABLED=true` for the private beta |
| Peer practice | `PEER_PRACTICE_ENABLED=true` for the private beta: peer reviews and live peer mocks, with reporting and automatic pair blocking |
| Retention semantics | As implemented and documented: owner deletion produces non-repliable tombstones ([39](39-recoverable-owner-comment-deletion.md)); moderation and appeal evidence is minimized ([40](40-mfa-community-reports-moderation.md), [41](41-community-appeals-status-admission.md)); account deletion cascades to reports, reviews and sessions; peer content is included in owner exports |
| Restriction appeals | The existing in-app appeal policy ([43](43-reviewed-expiring-community-restrictions.md)) is approved for the private beta |

**Still open as engineering or operations:** external restriction notices by
email (this needs the account mail worker and Resend configured), and the
operated moderation routine, including how often the owner reviews the queue.

## Private-beta access

The [activation record](70-azure-private-beta-activation.md) describes a
*free* invite-only beta, but production had no entitlement grants and billing
is disabled. That left mock interviews, AI grading, projects and study plans
locked for every member. With `PRIVATE_BETA_PRO_ACCESS=true`, each invited
member receives an explicit `promotion` grant of `pro-v1`, with source
`private-beta-2026:<user>` and a fixed window from 2026-11-27 to 2027-05-26:
- at registration;
- for existing members, through the
  `dist-server/entitlements/cli.js private-beta` backfill.

The grant is audited like any other source and appears in owner exports. AI
spend stays bounded by the usage policy above. Extending or ending the beta is
a new owner decision.

The owner confirmed this free private-beta Pro access on 2026-11-28. To stop
new grants, set `PRIVATE_BETA_PRO_ACCESS=false`; grants already issued remain
until they are revoked through the entitlement service.

## Deployment changes made with this record

- `deploy/azure-vm/service.env.example` enables community writing, peer
  practice and managed AI with Entra ID, leaving the secrets and prices above
  empty. Preflight and startup fail until they are set.
- `deploy/azure-vm/interview-studio-ai-worker.service` runs
  `dist-server/ai/cli.js worker` with the same container hardening as the
  other workers. The installer installs it disabled, like the other units.

Rolled out to the operated VM on 2026-11-27 at the owner's request. Release
evidence is in [70](70-azure-private-beta-activation.md#release-a3fbde3-2026-11-27).

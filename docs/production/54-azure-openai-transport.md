# 54 - Azure OpenAI transport compatibility

**Status: adapter implemented, fixture-verified and authentically probed with
the authorized `gpt-6.1-sol` Azure deployment; operation-specific managed
dispatch now exists in [66](66-managed-ai-native-worker.md), while participant
admission remains disabled.**

This checkpoint tracks
[#47](https://github.com/huangyingting/ClearBar/issues/47). The user
authorized Azure OpenAI configuration from the adjacent local project. Secrets
remain external to this repository and must never be copied into source,
documentation, artifacts, logs or issue comments.

## Configuration

Configure exactly one provider family. Azure requires all four settings:

```text
AZURE_OPENAI_ENDPOINT
AZURE_OPENAI_API_KEY
AZURE_OPENAI_DEPLOYMENT
AZURE_OPENAI_API_VERSION
```

The endpoint must be an HTTPS origin (loopback HTTP is accepted only for tests),
the deployment is a bounded identifier and the API version is a dated Azure
version. Mixing any `OPENAI_*` setting with `AZURE_OPENAI_*` fails startup.

Azure requests use the deployment chat-completions route, configured
`api-version` query, `api-key` authentication and the newer
`max_completion_tokens` output bound while retaining the existing timeout,
shutdown cancellation and response validation. Client capabilities expose only
configured availability and deployment name.

## Entra ID authentication

Set `AZURE_OPENAI_AUTH=entra` to authenticate with a bearer token for
`https://cognitiveservices.azure.com/.default` instead of a key. This also works
for resources with local authentication disabled. `AZURE_OPENAI_API_KEY` must
then be absent, and exactly one identity must be configured:

| Identity | Settings |
|---|---|
| Service principal (secret) | `AZURE_AI_TENANT_ID`, `AZURE_AI_CLIENT_ID`, `AZURE_AI_CLIENT_SECRET` |
| Service principal (certificate) | `AZURE_AI_TENANT_ID`, `AZURE_AI_CLIENT_ID`, `AZURE_AI_CLIENT_CERTIFICATE`: a PEM with its private key, either base64-encoded or with `\n` escapes |
| Managed identity | `AZURE_AI_USE_MANAGED_IDENTITY=true`, plus `AZURE_AI_CLIENT_ID` for a user-assigned identity |
| Azure CLI (operator or local hosts only) | `AZURE_AI_USE_AZURE_CLI=true`, optional `AZURE_AI_TENANT_ID`; reuses an `az login` session |

The identity needs **Cognitive Services OpenAI User** on the resource. Tokens
are cached until five minutes before expiry and are never logged. The worker
acquires a token *before* marking an operation as dispatched, so a sign-in
failure cancels the reservation at zero cost instead of producing an unknown
outcome. The same endpoint and `gpt-6.1-sol` deployment that the adjacent
ReadWise project uses were probed on 2026-11-27 through the Azure CLI identity.

## Evidence

The complete existing AI integration suite runs through an Azure-shaped fixture
and verifies routing, authentication, validated feedback/tutoring, explicit
upstream failures, late-response fencing and persisted work.

A synthetic readiness request containing no user data first identified
`gpt-5.6-terra` as available: an initial `max_tokens` request produced Azure
`unsupported_parameter`, while `max_completion_tokens` returned HTTP 200.
The preferred lower-cost `gpt-6.1-sol` deployment then returned HTTP 200 with
the same bounded request and expected response shape. The adjacent local
configuration now selects `gpt-6.1-sol` without copying its key or endpoint
into this repository. A production-built local application then used the real
adapter to submit a synthetic interview answer; Azure returned validated AI
feedback with a bounded numeric score.

## Authority boundary

The original adapter continues to support only the legacy local AI path. The
managed worker uses a separate all-or-nothing configuration, explicit pricing,
native claim fencing and atomic usage/result publication. Neither adapter grants
browser admission, consent UX, unknown-outcome reconciliation or launch
authority; those remain parent #10 work.

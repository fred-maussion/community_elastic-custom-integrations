{{- generatedHeader }}
# OVHcloud KMS and Secret Manager

The **OVHcloud KMS and Secret Manager** integration collects inventory metadata from the OVHcloud OKMS control-plane API (`/v2/okms/*`): KMS services, service keys, Secret Manager secrets and their versions, and mTLS access credentials.

Use it to monitor key posture (state, type, HSM versus software, age), secret rotation and version state, and credential expiry, and to detect configuration drift.

**Metadata only.** The integration never requests or stores secret values, key material or credential certificates and private keys. It never sends `includeData`, and the CEL programs and ingest pipelines drop any `data`, `keys`, `keysPEM`, `privateKeyPEM`, `certificatePEM` or `csr` member they might receive.

Each poll is a **snapshot**: every interval, the full inventory is collected again. There is no event time and no "updated since" filter in the API, so `@timestamp` is the collection time. A key state change (for example `ACTIVE` to `DEACTIVATED`) shows up as a difference between two snapshots. Audit logs (who accessed what, and when) are not available from this API: OVHcloud pushes them to a Logs Data Platform stream, which this integration does not read.

## Data streams

### `service`

Collects the OKMS services (one per region and domain) with their key, secret and version counts, PCI DSS flag, state and endpoints.

**ECS fields**: `cloud.provider`, `cloud.region`, `cloud.instance.id`, `event.kind`, `event.category`, `event.type`

{{ fields "service" }}

{{ event "service" }}

### `service_key`

Collects the service keys of every OKMS service: state, type, size or curve, allowed operations, protection level (HSM or software), extractability, creation time and consumers. Key material is never collected.

**ECS fields**: `cloud.provider`, `cloud.instance.id`, `event.kind`, `event.category`, `event.type`

{{ fields "service_key" }}

{{ event "service_key" }}

### `secret`

Collects the Secret Manager secrets of every OKMS service: path, current version, version count, creation and update time, and settings such as `cas_required`. Secret values are never collected. The secret `custom_metadata` is free-form text entered by users and is collected as is: do not put sensitive data in it.

**ECS fields**: `cloud.provider`, `cloud.instance.id`, `event.kind`, `event.category`, `event.type`

{{ fields "secret" }}

{{ event "secret" }}

### `secret_version`

Collects the version metadata (id, state, creation and deactivation time) of every secret. It makes one request per secret, so it is the most expensive stream on large estates. Secret values are never collected.

**ECS fields**: `cloud.provider`, `cloud.instance.id`, `event.kind`, `event.category`, `event.type`

{{ fields "secret_version" }}

{{ event "secret_version" }}

### `credential`

Collects the mTLS access credentials of every OKMS service: status, certificate type, creation and expiry time and the identities they are bound to. Certificates, CSRs and private keys are never collected.

**ECS fields**: `cloud.provider`, `cloud.instance.id`, `related.user`, `event.kind`, `event.category`, `event.type`

{{ fields "credential" }}

{{ event "credential" }}

## Dashboard

The package ships one dashboard, **[Logs OVHcloud KMS] Key Management & Secret Manager**. Because every poll re-collects the full inventory, its panels show the latest snapshot of each object in the selected time range. An object deleted in OVHcloud stays visible until its last snapshot leaves the time range, and the default 24 hour range is too short if you collect less often than once a day: widen the range to at least the collection interval. The region filter only applies to the `service` stream, because only that stream carries `cloud.region`.

## Requirements

- Kibana 9.5 or later (the bundled dashboard requires it).
- Elastic Agent able to reach the OVHcloud API host over HTTPS. No inbound port is needed.
- One of the following sets of credentials, depending on the authentication method you choose:
  - **OAuth2 service account (default, recommended)**: an OVHcloud IAM service account with a **read-only** IAM policy.
  - **Legacy application key**: an OVHcloud application key, application secret and consumer key.

## Setup

### Authentication methods

The **Authentication method** variable selects how the integration authenticates. It defaults to `oauth2`.

| Method | Variables used | Notes |
|---|---|---|
| `oauth2` (default, recommended) | OAuth2 – Client ID, OAuth2 – Client Secret, OAuth2 – Token URL | IAM service account scoped by an IAM policy, no human identity attached, no expiry. |
| `legacy` | Legacy – Application Key, Legacy – Application Secret, Legacy – Consumer Key | Every request is signed. Acceptable for tests or where service accounts are not available. |

The variables of the method you do not use are ignored. If a variable of the selected method is empty, the data streams emit a configuration error event instead of calling the API.

### Option 1: OAuth2 service account (recommended)

1. Log in to the [OVHcloud Control Panel](https://www.ovhcloud.com/manager/), then go to **IAM → Service Accounts** and create a service account. Note the **Client ID** and **Client Secret**; the secret is shown only once.
2. Go to **IAM → Policies** and create a policy for the service account, scoped to the OKMS service(s) to monitor (or all resources). **Resources must not be empty**, otherwise the policy grants nothing. Allow **only** these read-only actions:
   - `okms:apiovh:resource/get`
   - `okms:apiovh:serviceKey/get`
   - `okms:apiovh:secret/get`
   - `okms:apiovh:credential/get`
3. **Do not grant** `okms:apiovh:secret/version/getData`. It is the only action that returns secret values, and this integration does not need it.

### Option 2: Legacy application key, application secret and consumer key

1. Create an application at `https://eu.api.ovh.com/createApp/` (use the regional equivalent for CA/US). This gives the application key and application secret.
2. Request a consumer key for that application (`POST /auth/credential`) with a short validity and these rules:
   - `GET /v2/okms/resource`
   - `GET /v2/okms/resource/*`

   Validate the consumer key as a **dedicated technical user** whose IAM policy does not include `okms:apiovh:secret/version/getData`. Consumer key rules cannot exclude the `includeData` query parameter, so the IAM policy is the real guard against reading secret values.
3. Keep the three values: application key, application secret and consumer key.

The consumer key expires at the end of the validity you chose. When it expires every request fails and you must create a new consumer key and update the integration. For each request the integration computes the signature `"$1$" + SHA1(application_secret + "+" + consumer_key + "+GET+" + full_url + "++" + timestamp)` and sends it with the `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and `X-Ovh-Signature` headers. The timestamp is the OVHcloud server time, read from `<scheme>://<host>/1.0/auth/time` before each request chain, so clock skew on the Elastic Agent host does not break authentication.

> Do not enable **Enable Request Tracer** in production. The tracer writes the full HTTP requests and responses to disk: the bearer token (`oauth2`), or the signature headers and the consumer key (`legacy`), and response bodies that include secret `custom_metadata`. Treat trace files as secrets.

### Configure the integration

In Kibana, add the **OVHcloud KMS and Secret Manager** integration and fill in:

| Field | Value |
|---|---|
| OVHcloud API URL | `https://eu.api.ovh.com` (EU), `https://ca.api.ovh.com` (CA) or `https://api.us.ovhcloud.com` (US). Do not add a version suffix. |
| Authentication method | `oauth2` (default) or `legacy` |
| OAuth2 – Client ID / Client Secret | `oauth2` only: credentials of the service account |
| OAuth2 – Token URL | `oauth2` only: `https://www.ovh.com/auth/oauth2/token` (EU), `https://ca.ovh.com/auth/oauth2/token` (CA) or `https://us.ovhcloud.com/auth/oauth2/token` (US) |
| Legacy – Application Key / Application Secret / Consumer Key | `legacy` only: your application key, application secret and consumer key |

The OKMS services to monitor are discovered automatically from `GET /v2/okms/resource`. No service identifier is needed.

## Troubleshooting

- **HTTP 401** (`oauth2`): verify the client ID, client secret and token URL, and that the service account is active.
- **HTTP 403**: the IAM policy does not allow the read action of that stream (for example `okms:apiovh:credential/get`), or it is not scoped to the OKMS service. A failure on one service is reported as an error event and the other services are still collected.
- **Authentication failures** (`legacy`): HTTP 400/401/403 means a wrong application secret or consumer key, an expired consumer key, or a consumer key without the `GET /v2/okms/resource*` rules. An error on `GET /1.0/auth/time` means the API URL is wrong or unreachable.
- **Error event `auth_method is ... but ... are not all set`**: a credential of the selected authentication method is empty. If the message mentions an application key, the policy was saved with `oauth2` while the legacy variables are filled: change **Authentication method** to Legacy.
- **Incomplete snapshots on very large estates**: each page, service and secret costs one request, and a collection stops after the **Maximum executions per interval** limit. Raise it in the data stream advanced options if a stream stops before the end of the inventory.

## API usage

- `GET /v2/okms/resource`: list the KMS services
- `GET /v2/okms/resource/{okmsId}/serviceKey`: list the service keys
- `GET /v2/okms/resource/{okmsId}/secret`: list the secrets
- `GET /v2/okms/resource/{okmsId}/secret/{path}/version`: list the versions of a secret
- `GET /v2/okms/resource/{okmsId}/credential`: list the access credentials
- `GET /1.0/auth/time`: server time (legacy method only)

All lists are paginated with the `X-Pagination-Cursor` and `X-Pagination-Size` request headers and the `X-Pagination-Cursor-Next` response header.

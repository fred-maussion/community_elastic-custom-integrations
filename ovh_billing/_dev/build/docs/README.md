{{- generatedHeader }}
# OVHcloud Billing

## Overview

The **OVHcloud Billing** integration collects account profile data and invoice history from OVHcloud via the [OVHcloud REST API](https://api.ovh.com/console/).

OVHcloud is a European cloud provider offering bare metal servers, managed Kubernetes, databases, and more. This integration polls the OVHcloud account management API (`/me`) to collect account details and bill history for cost visibility and audit purposes.

### Compatibility

This integration is compatible with the OVHcloud API v1. Supported regions: EU (`eu.api.ovh.com`), CA (`ca.api.ovh.com`), and US (`api.us.ovhcloud.com`).

The bundled Kibana dashboards require **Kibana 9.5 or later**, which is the minimum Elastic Stack version for this integration.

### How it works

The integration authenticates with the OVHcloud API using either OAuth2 client credentials (IAM service account, default and recommended) or legacy signed requests (OVHcloud application key, application secret and consumer key). It polls:
- `/me` — for account profile information on each interval
- `/me/bill` → `/me/bill/{billId}/details` → `/me/bill/{billId}/details/{detailId}` — to discover invoices and collect per-service charge line items, tracking already-seen bill IDs via a cursor

## What data does this integration collect?

### `account` data stream

Collects the OVHcloud account profile (NIC handle, name, email, country, currency, legal form, and OVH subsidiary). Emits one event per poll interval.

**ECS fields set**: `user.name` (NIC handle), `user.email`, `user.full_name`, `cloud.provider`.

{{ fields "account" }}

{{ event "account" }}

### `bill` data stream

Collects per-service charge line items from OVHcloud invoices. Each event represents one charge line from a bill, containing the service description, cloud project identifier, quantity consumed, unit price, total price, and the billing period dates. New bills are tracked via a cursor so each bill's line items are collected only once.

This enables cost breakdown by service type (`ovh.billing.bill_detail.description`), by project (`ovh.billing.bill_detail.domain`), and over time (`@timestamp` = period end date).

**ECS fields set**: `event.id` (line item ID), `user.name` (NIC handle of the account the bill belongs to), `cloud.provider`.

#### Joining bills with the account data stream

The OVHcloud bill endpoints do not return the account identifier, so on each collection the `bill` data stream makes one extra `GET /me` request and keeps only the `nichandle` string, which it adds to every bill document as `user.name` (the same field the `account` data stream sets). No other field of `/me` (address, email, phone, VAT, ...) is copied into the bill documents. The consumer key rule `GET /me` is therefore required for the `bill` data stream too (it is already listed in the permissions below).

This makes it possible to join bills and accounts, for example in ES|QL:

```esql
FROM logs-ovh_billing.bill-*
| STATS total = SUM(ovh.billing.bill_detail.total_price) BY user.name, ovh.billing.bill_detail.currency_code
```

If `GET /me` fails (for example HTTP 403 because the permission is missing), the bills are still collected but without `user.name`, and one error event describing the failure (`GET /me: <status or error message>`) is emitted in the same collection. Documents collected before this version do not have `user.name`; clear the cursor state of the `bill` data stream to re-collect them with it.

{{ fields "bill" }}

{{ event "bill" }}

## What do I need to use this integration?

- An OVHcloud account.
- One of the following sets of credentials, depending on the authentication method you choose:
  - **OAuth2 service account (recommended)**: an OVHcloud IAM service account (client ID + client secret) with read access to account and billing data.
  - **Legacy application key**: an OVHcloud application key, application secret and consumer key (see below).

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. See [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html).

### Authentication methods

The **Authentication method** variable selects how the integration authenticates. It defaults to `oauth2`, so existing configurations keep working without any change.

| Method | Variables used | Notes |
|---|---|---|
| `oauth2` (default, recommended) | OAuth2 – Client ID, OAuth2 – Client Secret, OAuth2 – Token URL | IAM service account scoped by an IAM policy, no human identity attached, no expiry. |
| `legacy` | Legacy – Application Key, Legacy – Application Secret, Legacy – Consumer Key | Every request is signed. Acceptable for tests or where service accounts are not available. |

The variables of the method you do not use are ignored. If a variable of the selected method is empty, the data streams emit a configuration error event instead of calling the API.

### Set up on OVHcloud

#### Option 1: OAuth2 service account (recommended)

1. Log into the [OVHcloud Control Panel](https://www.ovhcloud.com/manager/).
2. Navigate to **IAM** → **Service Accounts** → **Create a service account**.
3. Note the **Client ID** and **Client Secret** (shown only once).
4. Create an IAM policy and assign it to the service account with the following permissions:

**Product**: `OVHcloud customer account`

| Permission | Description |
|---|---|
| `account:apiovh:me/GET` | Read account profile (`/me`) |
| `account:apiovh:me/bill/GET` | List invoices (`/me/bill`) |
| `account:apiovh:me/bill/*/GET` | Read individual invoice details (`/me/bill/{billId}`) |

#### Option 2: Legacy application key, application secret and consumer key

1. Create an application at `https://eu.api.ovh.com/createApp/` (use the regional equivalent for CA/US). This gives the application key and application secret.
2. Request a consumer key for that application (`POST /auth/credential`) with the minimum access rules and a short validity:
   - `GET /me`
   - `GET /me/bill*`

   Validate the consumer key with the link returned by the call, logged in as a dedicated technical user rather than a personal account.
3. Keep the three values: application key, application secret and consumer key.

The consumer key expires at the end of the validity you chose. When it expires every request fails with an authorization error and you must create a new consumer key and update the integration. For each request the integration computes the signature `"$1$" + SHA1(application_secret + "+" + consumer_key + "+GET+" + full_url + "++" + timestamp)` and sends it with the `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and `X-Ovh-Signature` headers. The `bill` data stream makes several requests per collection (the bill list, then the details of each bill), and each one is signed with its own URL. The timestamp is the OVHcloud server time, read from `<scheme>://<host>/1.0/auth/time` of the configured API URL before each collection, so a clock skew on the Elastic Agent host does not break authentication (OVHcloud rejects requests whose timestamp is more than about 30 seconds off).

> Do not enable **Enable Request Tracer** in production. The tracer writes the full HTTP requests to disk, including the bearer token (`oauth2`) or the signature headers and consumer key (`legacy`).

#### Step 2 — Configure the integration in Kibana

Add the **OVHcloud Billing** integration and provide:

| Field | Value |
|---|---|
| OVHcloud API URL | `https://eu.api.ovh.com/1.0` (EU) |
| Authentication method | `oauth2` (default) or `legacy` |
| OAuth2 – Client ID | `oauth2` only: your service account client ID |
| OAuth2 – Client Secret | `oauth2` only: your service account client secret |
| OAuth2 – Token URL | `oauth2` only: `https://www.ovh.com/auth/oauth2/token` (EU) |
| Legacy – Application Key | `legacy` only: your application key |
| Legacy – Application Secret | `legacy` only: your application secret |
| Legacy – Consumer Key | `legacy` only: your consumer key |

### Validation

After deploying, navigate to **Discover** in Kibana and filter on `data_stream.dataset: ovh_billing.account` or `data_stream.dataset: ovh_billing.bill`.

## Troubleshooting

- **HTTP 401** (`oauth2`): Verify the client ID and client secret are correct and the service account is active.
- **HTTP 403** (`oauth2`): The service account does not have permission to read account or billing data. Check IAM policy assignments.
- **Authentication failures** (`legacy`): HTTP 400/401/403 (for example `This call has not been signed`, `invalid signature`) means a wrong application secret or consumer key, an expired consumer key, or a consumer key without the `GET /me` and `GET /me/bill*` rules. An error on `GET /1.0/auth/time` means the API URL is wrong or unreachable.
- **Error event `auth_method is ... but ... are not all set`**: a credential of the selected authentication method is empty. If the message ends with "An application key is set: to use the legacy method, change Authentication method to Legacy", the policy was saved with the `oauth2` method while the legacy variables are filled: change the "Authentication method" list to Legacy and save.
- **Error event `GET /me: ...` on the `bill` data stream**: the account identifier could not be read, so the bill documents of that collection have no `user.name`. Check that the service account or the consumer key can read `GET /me`.
- **No bills collected**: Confirm the account has at least one bill. New bills are only collected once — clear the cursor state to re-collect all.

## Reference

### Inputs used
{{ inputDocs }}

### Vendor documentation links
- [OVHcloud API Console](https://api.ovh.com/console/)
- [OVHcloud IAM Service Accounts](https://help.ovhcloud.com/csm/en-account-iam-service-accounts)
- [First steps with the OVHcloud API (application key, consumer key, signature)](https://help.ovhcloud.com/csm/en-api-getting-started-ovhcloud-api)

{{ ilm }}
{{ transform }}

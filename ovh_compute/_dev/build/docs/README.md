{{- generatedHeader }}
# OVHcloud Public Cloud Compute Integration for Elastic

## Overview

The OVHcloud Public Cloud Compute integration collects virtual machine instance state data from the OVHcloud Public Cloud API. It provides a CMDB-style snapshot of all instances of one project, several projects, or all the projects of the account, refreshed on a configurable polling interval.

### Compatibility

This integration is compatible with the OVHcloud Public Cloud Compute v2 REST API. It supports all OVHcloud regions (EU, CA, US).

The bundled Kibana dashboards require **Kibana 9.5 or later**, which is the minimum Elastic Stack version for this integration.

### How it works

The integration polls the OVHcloud v2 API endpoint `GET /v2/publicCloud/project/{serviceName}/compute/instance` for each selected project (see [Project selection](#project-selection)) using either OAuth2 `client_credentials` authentication (IAM service account, default) or legacy signed requests (OVHcloud application key, application secret and consumer key). It handles cursor-based pagination to collect all instances across large projects, then ships each instance as an Elastic event with `event.kind: state`. Every event carries the project it comes from in `cloud.project.id`.

## What data does this integration collect?

The OVHcloud Public Cloud Compute integration collects log messages of the following types:

* **Instance state** — Full snapshot of each virtual machine instance in the project, including flavor, image, networking, power state, and resource status.

### Supported use cases

- **Asset inventory** — Maintain a current view of all VM instances in your OVHcloud project in Elastic
- **Change detection** — Detect instance creation, deletion, and state changes over time
- **Security posture** — Audit instance configurations, security groups, and network exposure
- **Cost visibility** — Track instance types and sizes across regions

### Dashboards

The package ships one dashboard, **[OVH] Compute – SRE Overview**. It gives an SRE view of the instances collected by the `instance` data stream, in five sections: fleet health, problems and errors, capacity and placement, image and security hygiene, and change tracking and collection. Each document is a state snapshot of one instance, so the panels count the latest state of each instance. The panels use ES|QL queries and the dashboard opens on the last 7 days.

## What do I need to use this integration?

- One or more OVHcloud Public Cloud projects with at least one instance
- One of the following sets of credentials, depending on the authentication method you choose:
  - **OAuth2 service account (recommended)**: an OVHcloud IAM service account with the **AI Operator** role (or equivalent read access to compute resources), and its OAuth2 client credentials (client ID and client secret)
  - **Legacy application key**: an OVHcloud application key, application secret and consumer key (see below)

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html). You can install only one Elastic Agent per host.

### Project selection

One policy can collect several projects, so there is no need to create one policy per project.

| **OVHcloud Project ID(s)** | Behaviour |
|---|---|
| empty (default for new policies) | **Discovery**: the integration lists the projects of the account with `GET /1.0/cloud/project` once at the start of every collection cycle, then collects the instances of each project one after the other. Projects created later are picked up at the next cycle. |
| one ID | Only that project is collected, no discovery request is made. This is how policies created with earlier versions behave. |
| comma-separated list (`id1,id2`) | Only those projects are collected, no discovery request is made. |

Both project variables are in the **Advanced options** of the integration settings, so the default (empty) collects every project of the account.

The optional **Excluded OVHcloud Project ID(s)** variable takes a comma-separated list of project IDs to skip. It is applied in all three cases above, for example to collect every project of the account except a sandbox project.

Projects are collected sequentially inside one agent input, with the same pagination and cursor logic. If a project fails (for example `403` because the credentials have no access to it, `404` because it was deleted, or a server error), the integration emits one error event whose message contains the project ID (`GET /v2/publicCloud/project/<id>/compute/instance: ...`) and continues with the next project. If the discovery request itself fails, an error event is emitted (`GET /1.0/cloud/project: ...`) and no project is collected until the next interval. If the account has no project, or all of them are excluded, no event is emitted.

Request volume: one collection cycle costs one request for the discovery (only when the project ID is empty), plus at least one request per project, plus one more request per page of 100 instances, plus one `GET /1.0/auth/time` request per evaluation in `legacy` mode. With N projects of fewer than 100 instances this is `1 + N` requests per interval (`N` when the project IDs are set). Raise the **Collection Interval** when you have many projects.

### Authentication methods

The **Authentication method** variable selects how the integration authenticates. It defaults to `oauth2`, so existing configurations keep working without any change.

| Method | Variables used | Notes |
|---|---|---|
| `oauth2` (default, recommended) | OAuth2 – Client ID, OAuth2 – Client Secret, OAuth2 – Token URL | IAM service account scoped by an IAM policy, no human identity attached, no expiry. |
| `legacy` | Legacy – Application Key, Legacy – Application Secret, Legacy – Consumer Key | Every request is signed. Acceptable for tests or where service accounts are not available. |

The variables of the method you do not select are ignored. If the selected method is missing a credential, the integration does not call the API and reports an error event that names the missing variables.

### Set up steps in OVHcloud

1. Log in to the [OVHcloud Control Panel](https://www.ovh.com/manager/).
2. If you want to collect only some projects, note their project IDs (serviceName) from the Control Panel URL: `/public-cloud/#/pci/projects/<ID>`. Leave the project ID empty to collect all the projects of the account.
3. Create credentials for **one** of the two methods below.

#### Option 1: OAuth2 service account (recommended)

1. Navigate to **IAM** → **Service Accounts** and create a new service account.
2. Assign the service account the **AI Operator** role, or a custom IAM policy that allows the read access to the compute instances (`/v2/publicCloud/project/*/compute/instance`) and, when the project ID is empty, the action `publicCloudProject:apiovh:get` (needed for the discovery request `GET /1.0/cloud/project`).
3. Generate client credentials (client ID and client secret). Save the secret — it is shown only once.

#### Option 2: Legacy application key, application secret and consumer key

1. Create an application on the OVHcloud API portal for your region (for example `https://eu.api.ovh.com/createApp/`). This gives you the application key and the application secret.
2. Request a consumer key for that application (`POST /auth/credential`) with the minimum access rules and a short validity. The minimal rules are `GET /cloud/project/*` (the instances of the projects) and, only when the project ID is empty (discovery), `GET /cloud/project` (the list of projects). Validate the consumer key with the link returned by the call, logged in as a dedicated technical user rather than a personal account.
3. Keep the three values: application key, application secret and consumer key.

The consumer key expires at the end of the validity you chose. When it expires every request fails with an authorization error and you must create a new consumer key and update the integration. For each request the integration computes the signature `"$1$" + SHA1(application_secret + "+" + consumer_key + "+GET+" + full_url + "++" + timestamp)` and sends it with the `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and `X-Ovh-Signature` headers. The timestamp is the OVHcloud server time, read from `<scheme>://<host>/1.0/auth/time` of the configured API URL before each API call, so a clock skew on the Elastic Agent host does not break authentication.

> Do not enable **Enable Request Tracer** in production. The tracer writes the full HTTP requests to disk, including the bearer token (`oauth2`) or the signature headers and consumer key (`legacy`).

#### Regional endpoint table

| OVHcloud Region | API URL | Token URL (`oauth2` only) |
|---|---|---|
| Europe (EU, default) | `https://eu.api.ovh.com` | `https://www.ovh.com/auth/oauth2/token` |
| Canada (CA) | `https://ca.api.ovh.com` | `https://ca.ovh.com/auth/oauth2/token` |
| United States (US) | `https://api.us.ovhcloud.com` | `https://us.ovhcloud.com/auth/oauth2/token` |

#### Vendor resources

- [OVHcloud IAM documentation](https://help.ovhcloud.com/csm/en-identity-access-management)
- [OVHcloud Public Cloud API reference](https://eu.api.ovh.com/console/#/cloud)
- [OVHcloud OAuth2 service accounts](https://help.ovhcloud.com/csm/en-account-api-oauth2)
- [First steps with the OVHcloud API (application key, consumer key, signature)](https://help.ovhcloud.com/csm/en-api-getting-started-ovhcloud-api)

### Set up steps in Kibana

1. In Kibana, go to **Fleet** → **Add integration** and search for **OVHcloud Public Cloud Compute**.
2. Add the integration and configure the following fields:
   - **OVHcloud API URL** — select the URL for your OVHcloud region
   - **OVHcloud Project ID(s)** — leave empty to discover and collect all the projects of the account, or set one project ID or a comma-separated list of project IDs
   - **Excluded OVHcloud Project ID(s)** — optional comma-separated list of project IDs to skip
   - **Authentication method** — `oauth2` (default) or `legacy`
   - For `oauth2`: **OAuth2 – Client ID**, **OAuth2 – Client Secret** and **OAuth2 – Token URL** (the token URL for your OVHcloud region)
   - For `legacy`: **Application Key**, **Application Secret** and **Consumer Key**
   - **Interval** — polling interval (e.g., `5m`; instances update infrequently)

### Validation

After deploying the integration, verify data is flowing:

1. In Kibana, open **Discover** and filter by `data_stream.dataset: ovh_compute.instance`.
2. Confirm events appear with `event.kind: state` and `cloud.provider: ovhcloud`.
3. Check that `cloud.instance.id`, `cloud.project.id`, `cloud.region`, and `cloud.machine.type` are populated. With several projects, group by `cloud.project.id` to see one bucket per project.

## Troubleshooting

- No data collected: Verify that the service account has the correct IAM role. With an empty project ID, also check the discovery permission (`publicCloudProject:apiovh:get`, or the `GET /cloud/project` rule of the consumer key); a missing permission gives an error event `GET /1.0/cloud/project: ...`. Test credentials by calling `GET /v2/publicCloud/project/{serviceName}/compute/instance` directly with a valid OAuth2 token.
- Authentication failures (`oauth2`): Ensure the token URL matches the API URL region (e.g., both EU or both CA).
- Authentication failures (`legacy`): HTTP 401/403 with `This call has not been signed` or `invalid signature` means a wrong application secret or consumer key, an expired consumer key, or a consumer key without the `GET /cloud/project/*` rule (or without `GET /cloud/project` when the project ID is empty). An error on `GET /1.0/auth/time` means the API URL is wrong or unreachable.
- Error event `auth_method is ... but ... are not all set`: a credential of the selected authentication method is empty. If the message ends with "An application key is set: to use the legacy method, change Authentication method to Legacy", the policy was saved with the `oauth2` method while the legacy variables are filled: change the "Authentication method" list to Legacy and save.
- Empty results: Confirm the project ID is correct and the project contains running instances. With an empty project ID, no event at all means that the account has no project or that all of them are excluded.
- One project missing in a multi-project policy: look for an error event whose message contains the project ID, the other projects are not affected by that failure.
- If you change the project IDs of an existing policy, the new selection is used from the next collection cycle; a cycle that was in progress may finish with the previous list.

## Performance and scaling

For projects with many instances, the integration handles cursor pagination automatically. When it collects several projects, they are processed one after the other by one agent input; to parallelise a large account, create several policies with disjoint project lists (or use the excluded project variable). The `5m` default interval is appropriate for most projects. For very large projects (hundreds of instances), consider increasing the timeout with `http_client_timeout`.

For more information on architectures that can be used for scaling this integration, check the [Ingest Architectures](https://www.elastic.co/docs/manage-data/ingest/ingest-reference-architectures) documentation.

## Reference

### Inputs used
{{ inputDocs }}

### API usage

These APIs are used with this integration:

* `GET /1.0/cloud/project` — lists the project IDs of the account (API v1), used once per collection cycle only when **OVHcloud Project ID(s)** is empty; requires the same authentication; IAM action `publicCloudProject:apiovh:get` or consumer key rule `GET /cloud/project`
* `GET /v2/publicCloud/project/{serviceName}/compute/instance` — lists all VM instances of a project with cursor pagination; requires an OAuth2 Bearer token (`oauth2`) or the signed `X-Ovh-*` headers (`legacy`)
* `GET /1.0/auth/time` — server time used for the request signature (`legacy` only; no authentication required)

### Vendor documentation links

- [OVHcloud Public Cloud Compute documentation](https://help.ovhcloud.com/csm/en-public-cloud-compute)
- [OVHcloud REST API reference](https://eu.api.ovh.com/console/#/cloud)
- [OVHcloud IAM and service accounts](https://help.ovhcloud.com/csm/en-identity-access-management)

### Data streams

#### instance

The `instance` data stream provides a periodic state snapshot of all OVHcloud Public Cloud virtual machine instances of the selected projects. Each document represents one instance at one point in time and carries its project in `cloud.project.id`.

##### instance fields

{{ fields "instance" }}

##### instance sample event

{{ event "instance" }}

{{ ilm }}

{{ transform }}

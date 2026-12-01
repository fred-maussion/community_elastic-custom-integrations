{{- generatedHeader }}
# OVHcloud Managed Databases Integration for Elastic

## Overview

The OVHcloud Managed Databases integration for Elastic collects cluster inventory and health state, backup records, and maintenance window data from the OVHcloud Public Cloud Databases REST API. It covers all supported database engines: PostgreSQL, MySQL, MongoDB, Valkey, OpenSearch, ClickHouse, and Kafka.

### Compatibility

This integration is compatible with the OVHcloud Public Cloud REST API v1 (`eu.api.ovh.com/v1`, `ca.api.ovh.com/v1`, `api.us.ovhcloud.com/v1`). It is tested against the EU endpoint.

The bundled Kibana dashboards require **Kibana 9.5 or later**, which is the minimum Elastic Stack version for this integration.

### How it works

The integration polls the OVHcloud REST API at configurable intervals using either OAuth2 `client_credentials` (IAM service account, default) or legacy signed requests (OVHcloud application key, application secret and consumer key). The Public Cloud projects can be discovered automatically (see [Project selection](#project-selection)), so one policy can cover a whole account. For each project and each configured database engine, it lists all cluster IDs, then fetches full details for each cluster. Backup and maintenance data are fetched from per-cluster sub-resources. Every document carries the project it comes from in `cloud.project.id`, its engine in `service.type` and its cluster in `service.id`.

## What data does this integration collect?

The OVHcloud Managed Databases integration collects events of the following types:

* **cluster** — Full cluster inventory and health state: configuration, engine, version, plan, flavor, status, network, nodes, connection endpoints, IP restrictions, backup configuration, and storage details.
* **backup** — Individual backup records per cluster: type, status, size, creation time, and storage regions.
* **maintenance** — Scheduled and pending maintenance windows per cluster: description, status, scheduled time, and applied time. Collected in two steps: the maintenance list endpoint of each cluster returns only maintenance IDs, so the integration then requests the details of each maintenance window (`.../maintenance/{maintenanceId}`), one request per window, each signed separately in legacy mode. A failing detail request produces an error event without stopping the other windows.

### Supported use cases

- Monitor OVHcloud managed database fleet health and operational status.
- Alert on cluster status changes (e.g., DEGRADED, LOCKED states).
- Track backup coverage and retention across all clusters and engines.
- Audit pending maintenance windows before scheduled execution windows.

### Dashboards

The package ships one dashboard, **[OVH] Managed Databases – SRE Overview**. It gives an SRE view of the managed databases collected by the three data streams (`logs-ovh_dbaas.cluster-*`, `logs-ovh_dbaas.backup-*` and `logs-ovh_dbaas.maintenance-*`): service inventory and health, nodes and capacity, backup freshness and size, applied and pending maintenance, and security and resilience. The panels use ES|QL queries. The dashboard opens on the last 3 years so that old backups and maintenance windows are visible, narrow the time range for day-to-day use.

## What do I need to use this integration?

- An OVHcloud account with one or more Public Cloud projects containing managed databases.
- One of the following sets of credentials, depending on the authentication method you choose:
  - **OAuth2 service account (recommended)**: an OVH IAM service account with a read-only policy scoped to your Public Cloud project(s), and its client ID and client secret. When the project ID is empty (project discovery) the account also needs the `publicCloudProject:apiovh:get` action. The IAM action names must be confirmed in the OVHcloud console.
  - **Legacy application key**: an OVHcloud application key, application secret and consumer key (see below).
- Elastic Agent 8.19+ or 9.1+.

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html).

### Authentication methods

The **Authentication method** variable selects how the integration authenticates. It defaults to `oauth2`, so existing configurations keep working without any change.

| Method | Variables used | Notes |
|---|---|---|
| `oauth2` (default, recommended) | Client ID, Client Secret, Token URL | IAM service account scoped by an IAM policy, no human identity attached, no expiry. |
| `legacy` | Legacy – Application Key, Legacy – Application Secret, Legacy – Consumer Key | Every request is signed. Acceptable for tests or where service accounts are not available. |

The variables of the method you do not select are ignored. If the selected method is missing a credential, the integration does not call the database API and reports an error event that names the missing variables.

### Project selection

The **OVHcloud Project ID(s)** and **Excluded OVHcloud Project ID(s)** variables select what is collected. They are advanced options (not shown by default): leave them empty to collect every project the credentials can see. The **Database Engines** variable is unchanged: it selects the engines that are queried in each selected project.

| OVHcloud Project ID(s) | What is collected |
|---|---|
| empty (default for new policies) | **Project discovery**: at the start of every collection cycle the integration lists the projects (`GET /1.0/cloud/project`, built from the scheme and host of the API URL) and collects every one of them. Projects created later are picked up at the next cycle. |
| one ID or a comma-separated list (`id1,id2`) | Only those projects are collected, no project discovery request is made. A policy created with an earlier version (one explicit project ID) behaves as before. |

The optional **Excluded OVHcloud Project ID(s)** variable takes a comma-separated list of project IDs to skip. It is applied to the discovered projects and to the projects listed in the OVHcloud Project ID(s) variable.

Each collection cycle works through a queue of projects, one project per evaluation (the engines, clusters and backups or maintenance windows of one project are collected in one evaluation), so a long account does not run in one go. If a request of a project fails (for example `403`, `404` or a server error) the integration emits an error event whose message contains the project ID (`GET /cloud/project/<id>/database: ...`) and continues with the next engine, cluster and project. If the project discovery request itself fails, an error event is emitted (`GET /1.0/cloud/project: ...`) and nothing is collected until the next interval. If the account has no project, or everything is excluded, or a project has no cluster, no document is emitted.

Request volume per collection cycle (`P` projects, `E` engines, `C` clusters in total, `B` backups or maintenance windows in total): `1 + P x E + C + B` requests for the backup and maintenance streams and `1 + P x E + C` for the cluster stream when the project ID is empty (the first term is absent when the project IDs are set). In `legacy` mode add one `GET /1.0/auth/time` request per evaluation, that is one per project. Raise the **Collection Interval** when you have many projects, or set the project IDs explicitly to avoid the discovery request.

### Set up steps in OVHcloud

Optionally note your **Public Cloud project ID(s)** (Public Cloud → Project → Overview → Project ID); they are discovered when left empty. Then create credentials for **one** of the two methods below.

#### Option 1: OAuth2 service account (recommended)

1. Log into the [OVHcloud Control Panel](https://www.ovh.com/manager/).
2. Navigate to **Identity and Access Management (IAM)** → **Service Accounts**.
3. Click **Create a service account**, enter a descriptive name (e.g., `elastic-dbaas-monitor`), and note the generated `clientId` and `clientSecret`.
4. Navigate to **IAM** → **Policies** → **Create a policy**.
5. Configure the policy:
   - Resource type: **Public Cloud Project**
   - Resource: select your specific Public Cloud project(s)
   - Actions: **Read** (grants GET access to all resources in the project, including databases). With explicit actions, use the database read actions of your project and, for project discovery (empty project ID), also add `publicCloudProject:apiovh:get`. Confirm the exact action names in the OVHcloud console.
6. Associate the policy to the service account you created.

#### Option 2: Legacy application key, application secret and consumer key

1. Create an application on the OVHcloud API portal for your region (for example `https://eu.api.ovh.com/createApp/`). This gives you the application key and the application secret.
2. Request a consumer key for that application (`POST /auth/credential`) with the minimum access rules `GET /cloud/project/*/database*` and, only when the project ID is empty (project discovery), `GET /cloud/project` (the list of projects), and a short validity. Validate the consumer key with the link returned by the call, logged in as a dedicated technical user rather than a personal account.
3. Keep the three values: application key, application secret and consumer key.

The consumer key expires at the end of the validity you chose. When it expires every request fails with an authorization error and you must create a new consumer key and update the integration. For each request (the project discovery request, the cluster list of every engine, then the cluster details, backups or maintenance windows) the integration computes the signature `"$1$" + SHA1(application_secret + "+" + consumer_key + "+GET+" + full_url + "++" + timestamp)`, where `full_url` is the exact URL sent, and sends it with the `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and `X-Ovh-Signature` headers. The timestamp is the OVHcloud server time, read from `<scheme>://<host>/1.0/auth/time` of the configured API URL at the start of each evaluation, so a clock skew on the Elastic Agent host does not break authentication.

> Do not enable **Enable Request Tracer** in production. The tracer writes the full HTTP requests to disk, including the bearer token (`oauth2`) or the signature headers and consumer key (`legacy`).

#### Vendor resources

- [OVHcloud IAM documentation](https://help.ovhcloud.com/csm/en-public-cloud-identity-access-management)
- [OVHcloud Public Cloud Databases documentation](https://help.ovhcloud.com/csm/en-public-cloud-databases)
- [OVH API Console](https://api.ovh.com/console/#/cloud/project/{serviceName}/database)

### Set up steps in Kibana

1. In Kibana, go to **Fleet** → **Integrations** and search for **OVHcloud Managed Databases**.
2. Click **Add OVHcloud Managed Databases**.
3. Configure the integration:
   - **Authentication method**: `oauth2` (default) or `legacy`.
   - For `oauth2`: **Client ID**, **Client Secret** (from your OVH IAM service account) and **Token URL** (default: `https://www.ovh.com/auth/oauth2/token` for EU; change for CA/US regions).
   - For `legacy`: **Application Key**, **Application Secret** and **Consumer Key**.
   - **API Base URL**: OVH REST API base URL (default: `https://eu.api.ovh.com/v1`).
   - In the advanced options: **OVHcloud Project ID(s)** (empty to discover all the projects, or one ID or a comma-separated list) and **Excluded OVHcloud Project ID(s)** (comma-separated list of projects to skip).
   - **Database Engines**: Comma-separated list of engine types to monitor (default includes all 7 supported engines).
4. Enable the data streams you want to collect (cluster, backup, maintenance) and configure per-stream polling intervals.
5. Save and deploy the policy.

### Validation

After deploying the integration, verify data is flowing:

1. In Kibana, go to **Discover** and filter by `data_stream.dataset: ovh_dbaas.cluster`.
2. You should see cluster documents within the first polling interval (default 5 minutes).
3. Check `data_stream.dataset: ovh_dbaas.backup` and `ovh_dbaas.maintenance` for the other streams.

## Troubleshooting

- No data is being collected: Verify that the service account has the correct IAM policy associated and, when you set the OVHcloud Project ID(s) variable, that the project ID is correct.
- Authentication errors (`401 Unauthorized`, `oauth2`): Confirm the `client_id` and `client_secret` are correct and the service account is enabled.
- Authentication failures (`legacy`): HTTP 400 `Client::BadRequest` (invalid signature), 401 or 403 means a wrong application secret or consumer key, an expired consumer key, or a consumer key without the `GET /cloud/project/*/database*` rule (or, with project discovery, the `GET /cloud/project` rule). An error on `GET /1.0/auth/time` means the API URL is wrong or unreachable.
- Error event `auth_method is ... but ... are not all set`: a credential of the selected authentication method is empty. If the message ends with "An application key is set: to use the legacy method, change Authentication method to Legacy", the policy was saved with the `oauth2` method while the legacy variables are filled: change the "Authentication method" list to Legacy and save.
- Discovery errors: an error event `GET /1.0/cloud/project: ...` means the credentials lack the project discovery permission (`publicCloudProject:apiovh:get`, or the `GET /cloud/project` rule of the consumer key). Set the project ID explicitly to avoid the discovery request. An error event `GET /cloud/project/<id>/database: ...` names the project whose request failed; the other projects are still collected.
- No event at all with an empty project ID means that the account has no project, that the projects have no database cluster for the selected engines, or that all the projects are excluded.
- Empty results for an engine: Verify you have clusters of that engine type in your project. Remove unused engines from the `engines` variable to reduce API call volume.
- Connection timeouts: Ensure outbound HTTPS (port 443) to `eu.api.ovh.com` and `www.ovh.com` is allowed from the Elastic Agent host.
- Non-EU region: Update both `token_url` (`oauth2` only) and `api_url` to your region's endpoints.

## Performance and scaling

The integration makes approximately `(projects × engines + clusters)` API calls per poll cycle for the cluster stream, plus the backup or maintenance detail requests for the other streams (see the request volume formula above). With 7 engines, 1 project and 10 clusters each, expect ~70–80 API calls per cluster poll. With project discovery every cycle also lists the projects. Increase the polling interval for large deployments to stay within rate limits.

For more information on architectures that can be used for scaling this integration, check the [Ingest Architectures](https://www.elastic.co/docs/manage-data/ingest/ingest-reference-architectures) documentation.

## Reference

### Inputs used

{{ inputDocs }}

### API usage

These APIs are used with this integration:

* `GET /1.0/auth/time` — server time used for the request signature (`legacy` only; no authentication required; once per evaluation)
* `GET /1.0/cloud/project` — lists the project IDs of the account (API v1, built from the scheme and host of the API URL), used once per collection cycle only when **OVHcloud Project ID(s)** is empty; requires the same authentication; IAM action `publicCloudProject:apiovh:get` or consumer key rule `GET /cloud/project` (confirm the IAM action name in the OVHcloud console)
* `GET /cloud/project/{serviceName}/database/{engine}` — list cluster IDs per engine
* `GET /cloud/project/{serviceName}/database/{engine}/{clusterId}` — cluster details
* `GET /cloud/project/{serviceName}/database/{engine}/{clusterId}/node/{nodeId}` — node details
* `GET /cloud/project/{serviceName}/database/{engine}/{clusterId}/backup/{backupId}` — backup record details
* `GET /cloud/project/{serviceName}/database/{engine}/{clusterId}/maintenance` — maintenance window IDs of a cluster
* `GET /cloud/project/{serviceName}/database/{engine}/{clusterId}/maintenance/{maintenanceId}` — maintenance window details

### Vendor documentation links

- [OVHcloud Public Cloud Databases documentation](https://help.ovhcloud.com/csm/en-public-cloud-databases)
- [OVH API Console — database endpoints](https://api.ovh.com/console/#/cloud/project/{serviceName}/database)
- [OVHcloud IAM documentation](https://help.ovhcloud.com/csm/en-public-cloud-identity-access-management)

### Data streams

#### cluster

The `cluster` data stream collects full cluster inventory and health state from all configured database engines. Each document represents one cluster at the time of polling.

##### cluster fields

{{ fields "cluster" }}

##### cluster sample event

{{ event "cluster" }}

#### backup

The `backup` data stream collects individual backup records per cluster. Each document represents one backup object.

##### backup fields

{{ fields "backup" }}

##### backup sample event

{{ event "backup" }}

#### maintenance

The `maintenance` data stream collects scheduled and pending maintenance window records per cluster. Each document represents one maintenance window. The list endpoint returns only the maintenance IDs, so each window is fetched with a second request to the detail endpoint.

##### maintenance fields

{{ fields "maintenance" }}

##### maintenance sample event

{{ event "maintenance" }}

{{ ilm }}

{{ transform }}

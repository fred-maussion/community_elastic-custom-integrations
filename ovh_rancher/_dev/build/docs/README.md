{{- generatedHeader }}
# OVHcloud Managed Rancher Service Integration

## Overview

The OVHcloud Managed Rancher Service integration for Elastic enables monitoring of [OVHcloud Managed Rancher Service (MRS)](https://www.ovhcloud.com/en/public-cloud/managed-rancher-service/) — a fully managed Kubernetes multi-cluster management platform built on SUSE Rancher. The integration collects service state, operational events, and asynchronous task records via the OVHcloud v2 REST API.

### Compatibility

This integration is compatible with the OVHcloud v2 API. OVHcloud Managed Rancher Service went GA on September 12, 2024 and is available in EU and Canada regions (not US OVHcloud regions as of the time of writing).

The bundled Kibana dashboards require **Kibana 9.5 or later**, which is the minimum Elastic Stack version for this integration.

### How it works

The integration polls the OVHcloud v2 API using either OAuth2 `client_credentials` authentication (IAM service account, default) or legacy signed requests (OVHcloud application key, application secret and consumer key). Three data streams are collected:

- **rancher** — polls the Rancher service state endpoint every 5 minutes for infrastructure visibility
- **event** — polls the event list endpoint every minute for near-real-time operational event capture
- **task** — polls the task list endpoint every minute for async operation audit records

The projects and the Rancher services can be discovered automatically (see [Project and Rancher service selection](#project-and-rancher-service-selection)), so one policy can cover a whole account. Every document carries the project it comes from in `cloud.project.id` and its Rancher service in `ovh_rancher.rancher.id` (rancher), `ovh_rancher.event.rancher_id` (event) or `ovh_rancher.task.rancher_id` (task).

## What data does this integration collect?

- **Service state** (`rancher`): resource status, deployed version and plan, region, networking configuration, IAM auth state, IP restriction list, and vCPU usage metric
- **Operational events** (`event`): lifecycle transitions including task starts, completions, errors, and configuration changes
- **Async tasks** (`task`): provisioning and configuration operations with step-level progress tracking and error details

### Supported use cases

- Infrastructure visibility: track Rancher service health, version, and configuration drift
- Alerting: detect TASK_ERROR events indicating failed upgrades or configuration changes
- Audit trail: record all async operations for compliance and troubleshooting

### Dashboards

The package ships one dashboard, **[OVH] Managed Rancher – SRE Overview**. It gives an SRE view of the Rancher services collected by the three data streams (`logs-ovh_rancher.rancher-*`, `logs-ovh_rancher.event-*` and `logs-ovh_rancher.task-*`): fleet inventory and health, version drift, capacity (orchestrated vCPUs), security posture, and task reliability. The panels use ES|QL queries and the dashboard opens on the last 4 days.

## What do I need to use this integration?

- An OVHcloud account with an active Public Cloud project
- An OVHcloud Managed Rancher Service instance (EU regions only)
- One of the following sets of credentials, depending on the authentication method you choose:
  - **OAuth2 service account (recommended)**: an OVHcloud IAM service account with read-only access to Rancher resources, and its OAuth2 client credentials (client ID and client secret). When the project ID is empty (project discovery) the account also needs the `publicCloudProject:apiovh:get` action. The IAM action names, in particular the one used for the discovery request, must be confirmed in the OVHcloud console (IAM policy editor, action list of the Public Cloud project resource type) because they are not verified against a live IAM policy.
  - **Legacy application key**: an OVHcloud application key, application secret and consumer key (see below)

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html). You can install only one Elastic Agent per host.

### Authentication methods

The **Authentication method** variable selects how the integration authenticates. It defaults to `oauth2`, so existing configurations keep working without any change.

| Method | Variables used | Notes |
|---|---|---|
| `oauth2` (default, recommended) | OAuth2 – Client ID, OAuth2 – Client Secret, OAuth2 – Token URL | IAM service account scoped by an IAM policy, no human identity attached, no expiry. |
| `legacy` | Legacy – Application Key, Legacy – Application Secret, Legacy – Consumer Key | Every request is signed. Acceptable for tests or where service accounts are not available. |

The variables of the method you do not select are ignored. If the selected method is missing a credential, the integration does not call the Rancher API and reports an error event that names the missing variables.

### Project and Rancher service selection

The **OVHcloud Project ID(s)**, **Excluded OVHcloud Project ID(s)** and **Rancher Service ID(s)** variables select what is collected. They are advanced options (not shown by default): leave them empty to collect everything the credentials can see.

| OVHcloud Project ID(s) | Rancher Service ID(s) | What is collected |
|---|---|---|
| empty (default for new policies) | empty (default) | **Full discovery**: at the start of every collection cycle the integration lists the projects (`GET /1.0/cloud/project`), then lists the Rancher services of each project (`GET /v2/publicCloud/project/{projectId}/rancher`) and collects every service. Projects and services created later are picked up at the next cycle. |
| one ID or a comma-separated list (`id1,id2`) | empty | Only those projects are collected, no project discovery request is made. The Rancher services of each project are discovered. |
| empty | one UUID or a comma-separated list | All the projects are discovered and only the listed services are collected, no Rancher service listing request is made. A listed service that does not exist in a project (HTTP 404) is skipped silently, since a service lives in only one project. |
| one ID or a list | one UUID or a list | No discovery request at all. This is how policies created with earlier versions behave (one project, one service): they keep working unchanged. A listed service that does not exist in a listed project produces an error event. |

The optional **Excluded OVHcloud Project ID(s)** variable takes a comma-separated list of project IDs to skip. It is applied to the discovered projects and to the projects listed in the OVHcloud Project ID(s) variable.

Each collection cycle works through a queue of projects and project/service pairs, one item per evaluation, so a long account does not run in one go. The `event` and `task` data streams keep their incremental cursor **per project and Rancher service** (a key `<project>|<service>`), so the history of one service never hides the events or tasks of another. If a project or a service fails (for example `403`, `404` or a server error) the integration emits one error event whose message contains the project ID and the service ID (for example `GET .../publicCloud/project/<id>/rancher/<id>/event: ...`) and continues with the next item. If the project discovery request itself fails, an error event is emitted (`GET /1.0/cloud/project: ...`) and nothing is collected until the next interval. If the account has no project, or a project has no Rancher service, or everything is excluded, no event is emitted.

Request volume per collection cycle (`P` projects, `R` Rancher services in total, `G` pages of 100 records per service for the `event` and `task` streams, at least one): `1 + P + R` requests for the `rancher` stream and `1 + P + R x G` for the `event` and `task` streams when both variables are empty, that is one project discovery request, one Rancher service list per project and one request per service (and per page). The first term is absent when the project IDs are set, and the `P` term is absent when the Rancher service IDs are set. In `legacy` mode add one `GET /1.0/auth/time` request per evaluation (one evaluation per project, per service and per page). For example 2 projects with 3 Rancher services in total cost `1 + 2 + 3 = 6` requests per interval for the `rancher` stream. The `event` and `task` streams poll every minute by default and repeat the discovery at every cycle: raise the **Collection Interval** when you have many projects, or set the project and service IDs explicitly to avoid the discovery requests.

### Set up steps in OVHcloud

1. Log in to the [OVHcloud Control Panel](https://www.ovh.com/manager/)
2. Optionally note your **OVHcloud Project ID(s)** from the Control Panel URL and your **Rancher Service ID(s)** from the Managed Rancher Service listing; they are discovered when left empty
3. Create credentials for **one** of the two methods below

#### Option 1: OAuth2 service account (recommended)

1. Navigate to **My account** → **IAM** → **Service Accounts** → **Create**
2. Give the service account a descriptive name (e.g. `elastic-rancher-monitoring`)
3. Save the **Client ID** and **Client Secret** (the secret is shown only once)
4. Grant the service account an IAM policy with read-only access to Rancher resources:
   - Resource type: `cloudProject`
   - Actions: `publicCloudProject:apiovh:rancher/get`, `publicCloudProject:apiovh:rancher/event/get`, `publicCloudProject:apiovh:rancher/task/get`
   - For project discovery (empty project ID) also add `publicCloudProject:apiovh:get`. Confirm the exact action names in the OVHcloud console.

#### Option 2: Legacy application key, application secret and consumer key

1. Create an application on the OVHcloud API portal for your region (for example `https://eu.api.ovh.com/createApp/`). This gives you the application key and the application secret.
2. Request a consumer key for that application (`POST /auth/credential`) with the minimum access rules, `GET /v2/publicCloud/project/*/rancher*` and, only when the project ID is empty (project discovery), `GET /cloud/project` (the list of projects), and a short validity. Validate the consumer key with the link returned by the call, logged in as a dedicated technical user rather than a personal account.
3. Keep the three values: application key, application secret and consumer key.

The consumer key expires at the end of the validity you chose. When it expires every request fails with an authorization error and you must create a new consumer key and update the integration. For each request (the project discovery request, the Rancher service list, then each service request) the integration computes the signature `"$1$" + SHA1(application_secret + "+" + consumer_key + "+GET+" + full_url + "++" + timestamp)` over the exact URL it requests, and sends it with the `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and `X-Ovh-Signature` headers. The timestamp is the OVHcloud server time, read from `<scheme>://<host>/1.0/auth/time` of the configured API URL before each API call (the time endpoint exists only under `/1.0`, even though the **OVHcloud API URL** ends with `/v2`), so a clock skew on the Elastic Agent host does not break authentication.

> Do not enable **Enable Request Tracer** in production. The tracer writes the full HTTP requests to disk, including the bearer token (`oauth2`) or the signature headers and consumer key (`legacy`).

#### Vendor resources

- [OVHcloud Managed Rancher Service documentation](https://docs.ovhcloud.com/en/guides/public-cloud/containers-orchestration/managed-rancher-service/getting-started)
- [OVHcloud IAM documentation](https://help.ovhcloud.com/csm/en-iam)
- [OVHcloud API console](https://api.eu.ovhcloud.com/console/)

### Set up steps in Kibana

1. In Kibana, go to **Management** → **Integrations** and search for **OVHcloud Managed Rancher Service**
2. Add the integration and configure the required fields:
   - **OVHcloud API URL**: select the regional endpoint matching your OVH account (default: EU)
   - **Authentication method**: `oauth2` (default) or `legacy`
   - For `oauth2`: **OAuth2 – Client ID**, **OAuth2 – Client Secret** and **OAuth2 – Token URL** (the regional token endpoint matching your OVH account)
   - For `legacy`: **Application Key**, **Application Secret** and **Consumer Key**
3. Optionally, in the advanced options: **OVHcloud Project ID(s)** (empty to discover all the projects, or one ID or a comma-separated list), **Excluded OVHcloud Project ID(s)** (comma-separated list of projects to skip) and **Rancher Service ID(s)** (empty to discover all the Rancher services of each project, or one UUID or a comma-separated list)

### Validation

After deploying the integration, verify data is flowing:

1. In Kibana **Discover**, filter by index pattern `logs-ovh_rancher.*`
2. You should see documents from the `rancher`, `event`, and `task` data streams
3. Check `ovh_rancher.rancher.resource_status` for service health and `event.outcome` for task results

## Troubleshooting

- 401 errors (`oauth2`): verify OAuth2 – Client ID and Client Secret are correct and the token URL matches your region
- 403 errors (`oauth2`): verify the service account IAM policy includes the required read-only Rancher actions
- Authentication failures (`legacy`): an HTTP 400 (`Client::BadRequest`), 401 or 403 means a wrong application secret or consumer key, an expired consumer key, a consumer key without the `GET /v2/publicCloud/project/*/rancher*` rule, or a clock problem. An error on `GET /1.0/auth/time` means the API URL is wrong or unreachable.
- Error event `auth_method is ... but ... are not all set`: a credential of the selected authentication method is empty. If the message ends with "An application key is set: to use the legacy method, change Authentication method to Legacy", the policy was saved with the `oauth2` method while the legacy variables are filled: change the "Authentication method" list to Legacy and save.
- Discovery errors: an error event `GET /1.0/cloud/project: ...` means the credentials lack the project discovery permission (`publicCloudProject:apiovh:get`, or the `GET /cloud/project` rule of the consumer key); an error event `GET .../publicCloud/project/<id>/rancher: ...` means the credentials cannot list the Rancher services of that project. Set the project ID and the Rancher service ID explicitly to avoid the discovery requests.
- No event at all with empty project and Rancher service IDs means that the account has no project, that the projects have no Rancher service, or that all the projects are excluded
- No data from event/task streams: the Rancher service may have no recent activity; check that the service ID is correct
- Wrong region: ensure the API URL and token URL both match your OVHcloud account region

## Performance and scaling

The integration polls at a configurable interval (default 5 minutes for service state, 1 minute for events and tasks). With discovery, every cycle also lists the projects and their Rancher services (see the request volume formula above). The projects and services of one policy are collected one after the other by one agent input; to parallelise a large account, create several policies with disjoint project lists (or use the excluded project variable). Event and task lists contain the full lifetime history of the Rancher service — the initial poll may fetch a large number of historical records depending on service age.

For more information on architectures that can be used for scaling this integration, check the [Ingest Architectures](https://www.elastic.co/docs/manage-data/ingest/ingest-reference-architectures) documentation.

## Reference

### Inputs used

{{ inputDocs }}

### API usage

These APIs are used with this integration:

- `GET /1.0/cloud/project` — lists the project IDs of the account (API v1, built from the scheme and host of the API URL), used once per collection cycle only when **OVHcloud Project ID(s)** is empty; requires the same authentication; IAM action `publicCloudProject:apiovh:get` or consumer key rule `GET /cloud/project`
- `GET /v2/publicCloud/project/{projectId}/rancher` — lists the Rancher services of a project, used once per project and cycle only when **Rancher Service ID(s)** is empty
- `GET /v2/publicCloud/project/{projectId}/rancher/{rancherId}` — Rancher service state
- `GET /v2/publicCloud/project/{projectId}/rancher/{rancherId}/event` — Operational events
- `GET /v2/publicCloud/project/{projectId}/rancher/{rancherId}/task` — Async tasks
- `GET /1.0/auth/time` — server time used for the request signature (`legacy` only; no authentication required)

These endpoints require an OAuth2 Bearer token (`oauth2`) or the signed `X-Ovh-*` headers (`legacy`).

OVHcloud API documentation: [https://api.eu.ovhcloud.com/console/](https://api.eu.ovhcloud.com/console/)

### Vendor documentation links

- [OVHcloud Managed Rancher Service](https://www.ovhcloud.com/en/public-cloud/managed-rancher-service/)
- [OVHcloud API first steps](https://docs.ovhcloud.com/en/guides/manage-and-operate/api/first-steps)
- [Rancher documentation](https://ranchermanager.docs.rancher.com/)

### Data streams

#### rancher

The `rancher` data stream collects the current state and configuration of the OVHcloud Managed Rancher Service instance, including resource status, deployed version and plan, region, networking, IAM auth configuration, IP restrictions, and vCPU usage metrics.

##### rancher fields

{{/* {{ fields "rancher" }} */}}

##### rancher sample event

{{/* {{ event "rancher" }} */}}

#### event

The `event` data stream collects operational lifecycle events from the OVHcloud Managed Rancher Service, including task start, task success, task error, and target specification change events.

##### event fields

{{/* {{ fields "event" }} */}}

##### event sample event

{{/* {{ event "event" }} */}}

#### task

The `task` data stream collects async operation records from the OVHcloud Managed Rancher Service, including provisioning, upgrade, and configuration change tasks with step-level progress tracking and error details.

##### task fields

{{/* {{ fields "task" }} */}}

##### task sample event

{{/* {{ event "task" }} */}}

{{ ilm }}

{{ transform }}

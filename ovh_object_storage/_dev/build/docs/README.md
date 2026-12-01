{{- generatedHeader }}
# OVHcloud Object Storage Integration for Elastic

## Overview

The OVHcloud Object Storage integration for Elastic enables monitoring of container inventory, configuration security posture, and storage policy state across your OVHcloud Public Cloud projects. It polls the OVHcloud REST API periodically and emits a full snapshot of each container's configuration, including encryption settings, versioning state, object lock (WORM) policies, and replication rules.

### Compatibility

This integration is compatible with the OVHcloud Public Cloud REST API (v1). It works with all OVHcloud regions (EU, CA, US) and all Object Storage tiers: Standard, High Performance, Infrequent Access, Active Archive, and Cold Archive.

The bundled Kibana dashboards require **Kibana 9.5 or later**, which is the minimum Elastic Stack version for this integration.

### How it works

The integration uses the CEL input to poll the OVHcloud REST API using either OAuth2 client credentials (IAM service account, default) or legacy signed requests (OVHcloud application key, application secret and consumer key). On each poll cycle it lists the containers of each region, fetches full configuration details for each container, and retrieves lifecycle rules. Each container produces one event documenting its full configuration state. The projects and the storage regions can be discovered automatically (see below), so one policy can cover a whole account.

## What data does this integration collect?

The OVHcloud Object Storage integration collects configuration state for the following data stream:

* **container** — Container inventory and configuration: encryption algorithm, versioning state, object lock (WORM) mode and period, replication rules, lifecycle policies, capacity metrics (object count and total bytes), and ownership information.

### Supported use cases

- **Security posture monitoring:** Detect unencrypted containers (`encryption.sseAlgorithm = plaintext`), versioning disabled or suspended after being enabled, and object lock misconfiguration.
- **Compliance auditing:** Track which containers have WORM compliance-mode locks, retention periods, and legal holds.
- **Capacity planning:** Monitor object count and total storage size per container over time.
- **Replication health:** Identify disabled replication rules that may indicate replication failures.

### Dashboards

The package ships one dashboard, **[OVH] Object Storage – SRE Overview**. It gives an SRE view of the containers collected by the `container` data stream, in four sections: key metrics, capacity and growth, security and data-protection posture, and inventory and data freshness. The data comes from periodic configuration snapshots, so it shows no request, latency or error data. The panels use ES|QL queries and the dashboard opens on the last 24 hours.

### Alerting rule template

The package also ships one alerting rule template, **[OVH] Object Storage – SRE Overview**, that you can enable from the rules page in Kibana. It runs every 5 minutes over the last hour and raises one alert per container that has not produced a configuration and size snapshot for more than 15 minutes. That means the container was deleted, or the integration or the Elastic Agent stopped polling (when every container alerts at once, look at the agent and the credential first). The rule uses an ES|QL query on `logs-ovh_object_storage.container-*`, links to the dashboard above and carries an investigation guide. It does not run until you create a rule from the template.

## What do I need to use this integration?

- An OVHcloud account with a Public Cloud project containing Object Storage containers.
- One of the following sets of credentials, depending on the authentication method you choose:
  - **OAuth2 service account (recommended)**: an OVHcloud IAM service account with the `publicCloudProject:apiovh:storage/get` permission on the target project(s), and its OAuth2 client ID and client secret. When the project ID is empty (project discovery) the account also needs the `publicCloudProject:apiovh:get` action, and when the region is empty (region discovery) the `region:apiovh:get` action. The IAM action names for the discovery requests must be confirmed in the OVHcloud console (IAM policy editor, action list of the Public Cloud project resource type) because they are not verified against a live IAM policy.
  - **Legacy application key**: an OVHcloud application key, application secret and consumer key (see below).
- Elastic Agent installed on a host with outbound HTTPS access to the OVHcloud API.

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html).

### Authentication methods

The **Authentication method** variable selects how the integration authenticates. It defaults to `oauth2`, so existing configurations keep working without any change.

| Method | Variables used | Notes |
|---|---|---|
| `oauth2` (default, recommended) | OAuth2 – Client ID, OAuth2 – Client Secret, OAuth2 – Token URL | IAM service account scoped by an IAM policy, no human identity attached, no expiry. |
| `legacy` | Legacy – Application Key, Legacy – Application Secret, Legacy – Consumer Key | Every request is signed. Acceptable for tests or where service accounts are not available. |

The variables of the method you do not select are ignored. If the selected method is missing a credential, the integration does not call the storage API and reports an error event that names the missing variables.

### Project and region discovery

The **OVHcloud Project ID(s)**, **Excluded OVHcloud Project ID(s)** and **Storage Region(s)** variables select what is collected. A single policy can cover every project and every storage region of the account.

| OVHcloud Project ID(s) | Storage Region(s) | Behaviour |
|---|---|---|
| empty | empty | **Full discovery**: at the start of every collection cycle the integration lists the projects (`GET /1.0/cloud/project`), then for each project it lists the regions (`GET /cloud/project/{serviceName}/region`) and reads the detail of each region (`GET /cloud/project/{serviceName}/region/{region}`). Only the regions whose `services` include one named `storage` are collected (most regions of a project, 19 to 24, do not support Object Storage). Projects and regions created later are picked up at the next cycle. |
| one ID or a comma-separated list | empty | Only those projects are collected, no project discovery request is made. Their storage-capable regions are discovered. |
| empty | one region or a comma-separated list (for example `GRA,SBG`) | All the projects are discovered, and only the listed regions are collected in each of them, no region discovery request is made. A project that does not have a listed region produces an error event for that region. |
| one ID or a list | one region or a list | No discovery request at all. This is how policies created with earlier versions behave (one project, one region): they keep working unchanged. |

The optional **Excluded OVHcloud Project ID(s)** variable takes a comma-separated list of project IDs to skip. It is applied to the discovered projects and to the projects listed in the OVHcloud Project ID(s) variable.

Each collection cycle works through a queue of projects and project/region pairs, one item per evaluation, so a long account does not run in one go. If a project or a region fails (for example `403`, `404` or a server error) the integration emits one error event whose message contains the project ID (and the region), for example `GET /cloud/project/<id>/region/<region>/storage: ...`, and continues with the next item. If the project discovery request itself fails, an error event is emitted (`GET /1.0/cloud/project: ...`) and nothing is collected until the next interval. If the account has no project, or all of them are excluded, no event is emitted. Every container event carries the project it was collected from in `cloud.project.id` and its region in `cloud.region`.

Request volume per collection cycle (`P` projects, `R` regions per project, `S` storage-capable regions in total, `C` containers in total): `1 + P x (1 + R) + S + 2 x C` requests when both variables are empty, that is one project discovery request, one region list and `R` region detail requests per project, one container list per storage region, and one detail plus one lifecycle request per container. The first term is absent when the project IDs are set, and the `P x (1 + R)` term is absent when the regions are set. In `legacy` mode add one `GET /1.0/auth/time` request per evaluation (`P + S` evaluations with full discovery). For example 2 projects of 20 regions with 7 storage regions and 30 containers cost `1 + 2 x 21 + 7 + 60 = 110` requests per interval. Raise the **Collection Interval** when you have many projects, or set the regions explicitly to avoid the region detail requests.

### Set up steps in OVHcloud

1. Log in to the [OVHcloud Control Panel](https://www.ovh.com/manager/).
2. Find your **Public Cloud project ID** (serviceName) in the project settings page.
3. Optionally note your **storage region(s)** (e.g., `GRA`, `SBG`, `BHS`). They are discovered when left empty.
4. Create credentials for **one** of the two methods below.

#### Option 1: OAuth2 service account (recommended)

1. Navigate to **IAM** → **Service Accounts** → **Create a service account**.
2. Note the generated **Client ID** and **Client Secret**. The secret is shown only once.
3. Navigate to **IAM** → **Policies** → **Create a policy**.
4. Set the resource type to **Public Cloud project**, select your project(s), and add the action `publicCloudProject:apiovh:storage/get`. For project discovery add `publicCloudProject:apiovh:get`, and for region discovery add `region:apiovh:get` (confirm the exact action names in the OVHcloud console).
5. Attach the policy to the service account you created.

#### Option 2: Legacy application key, application secret and consumer key

1. Create an application on the OVHcloud API portal for your region (for example `https://eu.api.ovh.com/createApp/`). This gives you the application key and the application secret.
2. Request a consumer key for that application (`POST /auth/credential`) with the minimum access rule `GET /cloud/project/*/region/*/storage*` and a short validity. For project discovery add the rule `GET /cloud/project`, and for region discovery the rule `GET /cloud/project/*/region*` (the region list and the region details). Validate the consumer key with the link returned by the call, logged in as a dedicated technical user rather than a personal account.
3. Keep the three values: application key, application secret and consumer key.

The consumer key expires at the end of the validity you chose. When it expires every request fails with an authorization error and you must create a new consumer key and update the integration. For each request (the project and region discovery requests, the container list, then the details and lifecycle of each container) the integration computes the signature `"$1$" + SHA1(application_secret + "+" + consumer_key + "+GET+" + full_url + "++" + timestamp)`, where `full_url` is the exact URL sent including its query string, and sends it with the `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and `X-Ovh-Signature` headers. The timestamp is the OVHcloud server time, read from `<scheme>://<host>/1.0/auth/time` of the configured API URL at the start of each poll, so a clock skew on the Elastic Agent host does not break authentication.

> Do not enable **Enable Request Tracer** in production. The tracer writes the full HTTP requests to disk, including the bearer token (`oauth2`) or the signature headers and consumer key (`legacy`).

#### Vendor resources

- [OVHcloud IAM documentation](https://help.ovhcloud.com/csm/en-public-cloud-identity-access-management)
- [OVHcloud Object Storage documentation](https://help.ovhcloud.com/csm/en-public-cloud-storage)
- [OVHcloud API console](https://api.ovh.com/console/)

### Set up steps in Kibana

1. In Kibana, go to **Fleet** → **Integrations** → search for "OVHcloud Object Storage".
2. Click **Add OVHcloud Object Storage**.
3. Configure the integration:
   - **OVHcloud API URL**: Select the URL for your region (EU: `https://eu.api.ovh.com/1.0`, CA: `https://ca.api.ovh.com/1.0`, US: `https://api.us.ovhcloud.com/1.0`).
   - **OVHcloud Project ID(s)**: leave empty to discover and collect all the projects of the account, or set one project ID (serviceName) or a comma-separated list of IDs.
   - **Excluded OVHcloud Project ID(s)**: optional comma-separated list of project IDs to skip.
   - **Authentication method**: `oauth2` (default) or `legacy`.
   - For `oauth2`: **OAuth2 – Client ID**, **OAuth2 – Client Secret** (from the service account created above) and **OAuth2 – Token URL** (match your region, `https://www.ovh.com/auth/oauth2/token` for EU).
   - For `legacy`: **Application Key**, **Application Secret** and **Consumer Key**.
   - **Storage Region(s)**: leave empty to discover the storage-capable regions of each project, or set one region or a comma-separated list (e.g., `GRA,SBG`).
4. Save and deploy the integration to your Elastic Agent.

### Validation

After deploying, navigate to **Discover** in Kibana and filter by `event.dataset: ovh_object_storage.container`. You should see container state events within the first polling interval (default: 5 minutes).

## Troubleshooting

- No data collected: Verify the service account has the correct IAM policy and that the `publicCloudProject:apiovh:storage/get` action is granted on the correct project.
- 401 Unauthorized (`oauth2`): Check that the Client ID and Client Secret are correct and that the OAuth2 – Token URL matches your region.
- Authentication failures (`legacy`): HTTP 400 `Client::BadRequest` (invalid signature), 401 or 403 means a wrong application secret or consumer key, an expired consumer key, or a consumer key without the `GET /cloud/project/*/region/*/storage*` rule. An error on `GET /1.0/auth/time` means the API URL is wrong or unreachable.
- Error event `auth_method is ... but ... are not all set`: a credential of the selected authentication method is empty. If the message ends with "An application key is set: to use the legacy method, change Authentication method to Legacy", the policy was saved with the `oauth2` method while the legacy variables are filled: change the "Authentication method" list to Legacy and save.
- Empty container list: Verify the Storage Region(s) are correct. The API is region-scoped; containers in other regions will not appear. With an empty region, a project whose regions do not offer the `storage` service yields no event.
- Discovery errors: an error event `GET /1.0/cloud/project: ...` or `GET /cloud/project/<id>/region: ...` means the credentials lack the discovery permission (`publicCloudProject:apiovh:get`, `region:apiovh:get`, or the `GET /cloud/project` and `GET /cloud/project/*/region*` consumer key rules). Set the project ID and the region explicitly to avoid the discovery requests.
- No event at all with an empty project ID means that the account has no project or that all of them are excluded.
- Rate limit errors (429): Reduce the polling interval or the number of containers being monitored.

## Reference

### Inputs used

{{ inputDocs }}

### API usage

These APIs are used with this integration:

* `GET /1.0/auth/time` — server time used for the request signature (`legacy` only; no authentication required)
* `GET /cloud/project` — list the projects (only when the project ID is empty)
* `GET /cloud/project/{serviceName}/region` — list the regions of a project (only when the region is empty)
* `GET /cloud/project/{serviceName}/region/{region}` — region details, the region supports Object Storage when its `services` include `storage` (only when the region is empty)
* `GET /cloud/project/{serviceName}/region/{region}/storage` — list all containers
* `GET /cloud/project/{serviceName}/region/{region}/storage/{name}?noObjects=true` — get container details
* `GET /cloud/project/{serviceName}/region/{region}/storage/{name}/lifecycle` — get lifecycle rules

### Vendor documentation links

- [OVHcloud Object Storage documentation](https://help.ovhcloud.com/csm/en-public-cloud-storage)
- [OVHcloud IAM documentation](https://help.ovhcloud.com/csm/en-public-cloud-identity-access-management)
- [OVHcloud API console](https://api.ovh.com/console/)

### Data streams

#### container

The `container` data stream provides a periodic snapshot of each OVHcloud Object Storage container's configuration state. Each event represents one container and includes its encryption settings, versioning status, object lock configuration, replication rules, lifecycle policies, and capacity metrics.

##### container fields

{{ fields "container" }}

{{ ilm }}

{{ transform }}

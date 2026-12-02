{{- generatedHeader }}
{{/*
This template can be used as a starting point for writing documentation for your new integration. For each section, fill in the details
described in the comments.

Find more detailed documentation guidelines in https://www.elastic.co/docs/extend/integrations/documentation-guidelines
*/}}
# OVHcloud Dedicated Servers Integration for Elastic

## Overview

The OVHcloud Dedicated Servers integration collects control-plane audit and activity data for OVHcloud bare-metal (dedicated) servers: the task/job history for every async operation performed on a server (reinstalls, reboots, IPMI/KVM access requests, firewall toggles, backup-FTP ACL changes, network changes), hardware intervention/incident history, an account-wide provisioning/activity log, and a current-state snapshot of backup-FTP IP allow-lists.

### Compatibility

This integration is compatible with OVHcloud Dedicated Servers (Bare Metal) accounts across all commercial ranges (Rise, Advance, Scale, High Grade) and all OVH regions (EU, CA, US) reachable via the OVH management API (`api.ovh.com` / `eu.api.ovh.com` / `ca.api.ovh.com` / `api.us.ovhcloud.com`).

The bundled Kibana dashboards require **Kibana 9.5 or later**, which is the minimum Elastic Stack version for this integration.

### How it works

This integration polls the OVHcloud REST API on a schedule using the CEL input. It does not collect operating-system-level logs from inside the dedicated server itself — only the control-plane data OVH's own management API exposes about the server (provisioning, hardware lifecycle, network configuration, and support/intervention tickets).

## What data does this integration collect?

The OVHcloud Dedicated Servers integration collects log messages of the following types:
* Task history — every async operation performed on a server (reinstalls, reboots, IPMI/KVM access requests and resets, firewall enable/disable, backup-FTP ACL changes, RIPE organization changes, floating-IP/virtual-MAC moves, hardware updates)
* Hardware intervention history — past and scheduled technical interventions on a server
* Provisioning/activity log — an account-wide, human-readable feed of server milestones (installs, reboots, network incident notices)
* Backup-FTP ACL snapshots — current-state IP allow-list entries for the dedicated backup storage feature

### Supported use cases

This integration is useful for security and operations teams that need visibility into control-plane changes on OVHcloud bare-metal infrastructure: detecting unexpected IPMI/KVM access requests, firewall state changes, or backup-FTP ACL modifications; auditing hardware intervention history; and tracking server reinstall/reboot activity across a fleet of dedicated servers.

## What do I need to use this integration?

You need an OVHcloud account with one or more Dedicated Servers, and one of the two supported authentication methods (see [Authentication methods](#authentication-methods)):
* **Legacy application key** (`auth_method: legacy`, the default): an OVHcloud application key, application secret and consumer key. Every request is signed.
* **OAuth2 service account** (`auth_method: oauth2`): an OVHcloud IAM service account (client ID and client secret, OAuth2 `client_credentials`).

Either credential must be limited to read access on the dedicated servers: for a consumer key, the access rule `GET /dedicated/server*` is enough (it covers `GET /dedicated/server`, `GET /dedicated/server/*` and `GET /dedicated/server/log`).

## Authentication methods

The `auth_method` variable selects how the integration authenticates. It applies to all data streams of the integration.

| `auth_method` | Variables used | Notes |
|---------------|----------------|-------|
| `legacy` (default) | `application_key`, `application_secret`, `consumer_key` | Application key, application secret and consumer key. The integration signs every request itself (`X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp`, `X-Ovh-Signature`). |
| `oauth2` | `client_id`, `client_secret`, `token_url` | IAM service account with the OAuth2 `client_credentials` flow (scope `all`). Requests carry the bearer token; nothing is signed and no credential is stored in the collection state. |

**Why is `legacy` the default here?** Versions up to 1.0.0 of this integration only supported the application key, application secret and consumer key, and policies created with them have no `auth_method` value. The default is therefore `legacy`, so that every existing policy keeps working unchanged after the upgrade to 1.1.0 (a policy without an `auth_method` value is treated as `legacy`). This is the opposite of the other OVHcloud integrations, where OAuth2 is the default. For new deployments we recommend the OAuth2 service account; select `oauth2` and fill in the OAuth2 variables to switch. The legacy variables are not mandatory in the policy form any more because they are only needed in `legacy` mode; if the selected method is missing its credentials the data stream reports a configuration error event (`invalid_authentication_configuration`) instead of collecting data.

### OAuth2 service account or consumer key?

* **IAM service account (OAuth2), recommended for production.** It is scoped by an IAM policy, has no human identity attached and does not expire. Grant it read-only (`get`) actions on the dedicated server resources only.
* **Consumer key (legacy).** Acceptable for tests or where service accounts are not available. Create it for a dedicated technical user, with the minimum access rule `GET /dedicated/server*` and a short validity. **A consumer key expires**: when it does, every call fails (HTTP 400/403) until a new key is created and configured; plan the rotation.
* **Clock skew (legacy only).** The signature includes a timestamp. The integration reads the OVHcloud server time (`GET /auth/time`) once, stores the offset to the agent clock and signs every request with the corrected time, so a skewed agent clock does not break authentication. OAuth2 mode does not call `/auth/time`.
* **Request tracer warning.** `Enable Request Tracer` writes the HTTP requests to disk. In `legacy` mode that includes the signature headers and in `oauth2` mode the bearer token. Only enable it for troubleshooting and delete the trace files afterwards.
* **Switching methods.** Changing `auth_method` in an existing policy resets the stored collection state of the data streams (they restart their sweep and may re-collect events once). The legacy credentials are kept in the collection state (cursor) only in `legacy` mode.

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html). You can install only one Elastic Agent per host.

Elastic Agent is required to stream data from the syslog or log file receiver and ship the data to Elastic, where the events will then be processed via the integration's ingest pipelines.

{{/* If agentless is available for this integration, include the following section. You can determine if agentless is available for this integration by checking the `manifest.yml` file, and looking for the existence of `policy_templates.deployment_modes.agentless.enabled: "true"`.
### Agentless deployment

Agentless deployments are only supported in Elastic Serverless and Elastic Cloud environments. Agentless deployments provide a means to ingest data while avoiding the orchestration, management, and maintenance needs associated with standard ingest infrastructure. Using an agentless deployment makes manual agent deployment unnecessary, allowing you to focus on your data instead of the agent that collects it.

For more information, refer to [Agentless integrations](https://www.elastic.co/guide/en/serverless/current/security-agentless-integrations.html) and [Agentless integrations FAQ](https://www.elastic.co/guide/en/serverless/current/agentless-integration-troubleshooting.html) 
*/}}

### Set up steps in ovh_dedicated_servers

1. **Legacy application key (default):** register an OVH application at the regional `createApp` URL (e.g. `https://eu.api.ovh.com/createApp/`) to obtain an application key and application secret. Then call `POST /auth/credential` with an `accessRules` body limited to `{"method": "GET", "path": "/dedicated/server*"}` (and a short `expiration` if your policy requires it), and validate the returned URL in a browser to obtain a consumer key.
2. **OAuth2 service account (recommended for new deployments):** in the OVHcloud Control Panel, go to IAM → Service Accounts, create a service account, and note the client ID and client secret. Assign an IAM policy that grants read-only (`get`) access to the account's dedicated-server resources.

#### Vendor resources
- [OVH API Console](https://api.ovh.com/console/#/dedicated/server)
- [OVH createApp (application key/secret registration)](https://eu.api.ovh.com/createApp/)
- [OVHcloud Bare Metal product page](https://www.ovhcloud.com/en/bare-metal/)

### Set up steps in Kibana

1. In Kibana, go to **Integrations** and search for "OVHcloud Dedicated Servers".
2. Add the integration and select an agent policy.
3. Configure the API base URL for your OVH region, select the **Authentication method** (`legacy` is the default) and fill in the variables of that method: application key, application secret and consumer key for `legacy`; OAuth2 client ID, client secret and token URL for `oauth2`.
4. Configure the polling interval for each data stream (defaults: `5m` for task/log, `15m` for intervention, `1h` for backup_acl).
5. Save and deploy the integration to the selected agent policy.

### Validation

After deployment, verify data is flowing by checking the `logs-ovh_dedicated_servers.*` data streams in Kibana's **Discover** view. Task events should appear after any async operation is performed against a dedicated server (e.g. a reboot or reinstall); intervention and log entries depend on account/server activity history; backup_acl entries only appear for servers that have the backup-FTP feature activated.

## Troubleshooting

- Configuration error event (`invalid_authentication_configuration`): the selected authentication method is missing credentials (for example `oauth2` without client ID, client secret or token URL, or `legacy` without application key, application secret or consumer key). Fill in the variables of the selected method. If the `oauth2` message ends with "An application key is set: to use the legacy method, change Authentication method to Legacy", the policy was saved with the `oauth2` method while the legacy variables are filled: change the "Authentication method" list to Legacy and save.
- 400 Bad Request (`Client::BadRequest`) in `legacy` mode: the signature was rejected, usually because the consumer key expired or one of the three legacy credentials is wrong.
- 401 Unauthorized in `oauth2` mode: the client ID/secret or the token URL region is wrong, or the service account has no IAM policy.
- 403 Forbidden with errorCode NOT_GRANTED_CALL: the consumer key (or IAM service account policy) is not scoped to `GET /dedicated/server*`. Recreate the credential with the correct access rules.
- 403 Forbidden "This credential is not valid": the consumer key was never validated in a browser after being requested, or was created for a different regional API endpoint (EU/CA/US) than the one configured.
- No task, intervention, or backup_acl events: these streams only emit documents when there is corresponding activity or configuration on the account (e.g. no data if no async operations have run recently, or if the backup-FTP feature was never activated on a given server). This is expected, not an error.
- No data at all: verify the configured API base URL matches your account's region and that outbound HTTPS (443) connectivity to that host is allowed from the Elastic Agent host.

## Performance and scaling
{{/* Add any vendor specific performance and scaling information to this section.
Performance and scaling information should be specific to sending data to Elasticsearch. It should not include information about the vendor product itself or generic information about performance and scaling.
*/}}
For more information on architectures that can be used for scaling this integration, check the [Ingest Architectures](https://www.elastic.co/docs/manage-data/ingest/ingest-reference-architectures) documentation.

## Reference

### Inputs used
{{/* All inputs used by this package will be automatically listed here. Do not modify this section. */}}
{{ inputDocs }}

### API usage
These APIs are used with this integration:
* `GET /dedicated/server` — list owned dedicated server service names
* `GET /dedicated/server/{serviceName}/task` and `/task/{taskId}` — task history
* `GET /dedicated/server/{serviceName}/intervention` and `/plannedIntervention` (plus `/{id}` detail) — hardware intervention history
* `GET /dedicated/server/log` — account-wide provisioning/activity log
* `GET /dedicated/server/{serviceName}/features/backupFTP/access` and `/{ipBlock}` — backup-FTP ACL entries

### Vendor documentation links
- [OVH API Console — Dedicated Server](https://api.ovh.com/console/#/dedicated/server)
- [OVH API machine-readable schema](https://eu.api.ovh.com/1.0/dedicated/server.json)
- [OVHcloud Bare Metal product page](https://www.ovhcloud.com/en/bare-metal/)

### Data streams

#### task

The `task` data stream provides the async task/job history for each OVHcloud dedicated server: reinstalls, reboots, IPMI/KVM access requests and resets, firewall enable/disable, backup-FTP ACL changes, RIPE organization changes, floating-IP/virtual-MAC moves, and hardware updates.

##### task fields

{{ fields "task" }}

##### task sample event

{{ event "task" }}

#### intervention

The `intervention` data stream provides past and scheduled hardware intervention/incident history for each OVHcloud dedicated server.

##### intervention fields

{{ fields "intervention" }}

##### intervention sample event

{{ event "intervention" }}

#### log

The `log` data stream provides an account-wide, human-readable feed of server provisioning/activity milestones (installs, reboots, network incident notices).

##### log fields

{{ fields "log" }}

##### log sample event

{{ event "log" }}

#### backup_acl

The `backup_acl` data stream provides a current-state snapshot of backup-FTP IP allow-list entries for each OVHcloud dedicated server that has the backup-FTP feature activated.

##### backup_acl fields

{{ fields "backup_acl" }}

##### backup_acl sample event

{{ event "backup_acl" }}

{{/* Export ILM Policies
     This accepts a list of data stream names as arguments, and will export the ILM Policies
     for each given data stream name. If no arguments are provided, all ILM Policies will be
     exported.

     If there are no ILM Policies defined, this will be an empty string.
*/}}
{{ ilm }}

{{/* Export Transforms
     This will export the transforms used by this integration.
     If there are no transforms defined, this will be an empty string.
*/}}
{{ transform }}

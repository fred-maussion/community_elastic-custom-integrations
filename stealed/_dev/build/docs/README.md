{{- generatedHeader }}
{{/*
This template can be used as a starting point for writing documentation for your new integration. For each section, fill in the details
described in the comments.

Find more detailed documentation guidelines in https://www.elastic.co/docs/extend/integrations/documentation-guidelines
*/}}
# Stealed Integration for Elastic

## Overview
The Stealed integration for Elastic collects exposed-credential data from [Stealed](https://stealed.io), a credential leak detection and infostealer monitoring service. It polls the Stealed REST API and ingests three kinds of data: credentials leaked in infostealer logs and combolists that match your organization's validated assets, leaked credentials on third-party sites that match your brand keywords, and the infostealer-compromised machines linked to your credentials.

This integration is community-maintained and is not an official Stealed or Elastic product.

### Compatibility
This integration uses the Stealed REST API (`https://api.stealed.io`) as published in its OpenAPI specification. It requires Kibana 9.4.0 or later, because the dashboards are built with the Dashboards API and the security rules use the 9.4 package format. It also requires a Stealed plan that includes API access. Access to the compromised machines data depends on your plan and workspace entitlements.

### How it works
Elastic Agent polls the Stealed REST API with an organization API key sent in the `X-Api-Key` header. Each data stream uses its own endpoint and page-based pagination of up to 200 rows per page.

- The `leak` and `keyword_leak` data streams request a bounded date window on every run and resume from the most recent date they collected. Each run re-reads the last day of the previous run so that day-granular dates and late-arriving rows are not missed. Documents are keyed on the credential hash, so rows that were already indexed are rejected as duplicates and are not stored twice. As a result, a later change to an already-indexed credential (for example a newer `last_seen`) is not re-indexed.
- The `machine` data stream collects the full machine inventory on every run, because the API offers no way to request only changed machines. Stealed rebuilds the inventory nightly, so the default interval is 24 hours.

## What data does this integration collect?
The Stealed integration collects the following types of data:
* `leak`: one event per leaked credential (identified by a deduplication hash), with the leak type, scope, audience category, first and last seen dates, source counts, and the machine details (stealer family, victim IP addresses, computer and user names, country) seen across all occurrences. By default passwords are never collected in clear text: only the fingerprint returned by the API is kept. An optional setting (see "Clear-text passwords" below) retrieves clear-text passwords for the credentials your Stealed organization is allowed to read.
* `keyword_leak`: one event per leaked credential on a third-party site that matches one of your active keywords, including the matched keyword.
* `machine`: one event per compromised machine, with the stealer family, geography, scope (`internal` when an employee credential was found on the machine), and counts of stolen credentials, cookies, installed software and processes.

### Supported use cases
- Detect employee and customer credentials exposed by infostealer malware before they are used.
- Prioritize incident response on machines that hold employee credentials or still-valid session cookies.
- Correlate leaked credentials with the machines they were stolen from by joining `stealed.machine.origin_hash` (machine data stream) to `event.id` (leak data stream). This links one representative credential per machine.

## What do I need to use this integration?
- A Stealed organization with a plan that includes API access.
- At least one validated asset (for example a domain with its DNS ownership verified) in your Stealed organization. Without a validated asset the API is expected to return no leak data.
- For the `keyword_leak` data stream, at least one active keyword configured in Stealed.
- An API key created by an administrator or owner of the Stealed organization.
- Outbound HTTPS access from Elastic Agent to `api.stealed.io`.

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html). You can install only one Elastic Agent per host.

Elastic Agent polls the Stealed API and ships the data to Elastic, where the events are processed by the integration's ingest pipelines.

### Set up steps in Stealed

1. Sign in to [app.stealed.io](https://app.stealed.io).
2. Make sure your domains are added as assets and validated, and that the keywords you want to monitor are configured.
3. Open the organization switcher at the bottom left and go to **Organization Settings** > **API Keys** (older Stealed versions label this **API** > **API Integration**).
4. Select **New API key**, give it a descriptive name such as `elastic ingestion`, and select **Create**.
5. Copy the API key immediately. The full secret is shown only once.
6. All data streams require the `leaks:read` scope. Grant the `leaks:secrets` scope only if you want to enable clear-text password retrieval (see "Clear-text passwords" below); otherwise do not grant it.

#### Vendor resources
- [Stealed API documentation](https://docs.stealed.io/api)
- [Stealed OpenAPI specification](https://api.stealed.io/openapi.json)

### Set up steps in Kibana

1. In Kibana, go to **Management** > **Integrations** and search for **Stealed**.
2. Select **Add Stealed**.
3. Configure the following settings:
   - **Stealed API URL**: the API base URL. The default is `https://api.stealed.io`.
   - **API Key**: the organization API key created above.
4. Enable the data streams you need and review their settings:
   - `leak`: **Interval** (default `1h`), **Initial Interval** (default `168h`, how far back the first run looks), the identifier column (default `all`, which returns both external and internal leaks), and the advanced option **Retrieve clear-text passwords** (default off).
   - `keyword_leak`: **Interval** (default `1h`) and **Initial Interval** (default `168h`).
   - `machine`: **Interval** (default `24h`). Polling more often returns the same data and consumes the machine route quota of your Stealed workspace.
5. Save the integration and add it to an agent policy.

### Validation
1. In Kibana, open **Discover** and select the `logs-stealed.leak-*`, `logs-stealed.keyword_leak-*` or `logs-stealed.machine-*` data views.
2. Confirm that documents arrive after the first polling interval.
3. If a data stream stays empty, check that your Stealed organization has validated assets (and active keywords for `keyword_leak`) and that the selected time range covers the collected dates.

### Clear-text passwords
The `leak` data stream can retrieve clear-text passwords through the optional **Retrieve clear-text passwords** setting (`unmask_passwords`, off by default). It sends `unmask=true` to the Stealed API. Review the following before you enable it:
- The API key must have the `leaks:secrets` scope, and only credentials whose domain has proved DNS ownership in Stealed (or was granted access by Stealed) come back in clear. The decision is made for each row, so a response can mix clear and fingerprint rows.
- Stealed writes every response that returns clear text to its access journal as a sensitive read, so each poll that returns clear rows is recorded against the API key.
- Clear-text passwords are indexed in `stealed.leak.password.clear` and the document is tagged `stealed_clear_text_password`. Restrict access to this data stream and field (for example with Elasticsearch document or field level security) and apply a short retention. When a clear-text password is returned (or any password that is not a fingerprint), `event.original` is stored with the password replaced by `<redacted>`.
- Do not enable **Enable Request Tracer** (or agent debug logging of events) together with this option: the tracer file on the Elastic Agent host contains the API responses, including clear-text passwords.
- Documents are keyed on the credential hash, so the option only affects credentials collected after you enable it. Rows already indexed as fingerprints are not updated, a domain that is verified later is not backfilled, and clear-text values that were indexed stay in Elasticsearch after you turn the option off.
- Only the `leak` data stream supports this option. The `keyword_leak` and `machine` data streams never contain clear-text passwords.

## Dashboards and detection rules

### Dashboards
The integration installs three dashboards, all tagged for Elastic Security:
- `[Logs Stealed] Exposure overview`: leaked credentials over time by scope and leak type, breakdowns by audience, domain, stealer family, infected-machine country and software, and a table of the latest internal and enterprise exposures.
- `[Logs Stealed] Compromised machines`: the current inventory of compromised machines (latest daily snapshot), newly collected machines per day, breakdowns by family, country, scope, domain-joined state and identity, and the internal machines with their stolen credential and cookie counts.
- `[Logs Stealed] SOC triage`: a prioritized worklist: internal machines with live session cookies, new internal exposures in the last 7 days, and credentials stolen by an infostealer.

The machine panels read only the latest snapshot and count machines by `event.id` (the hwid, or the machine hash when the hwid is masked), because the machine data stream is re-sent in full every day.

### Detection rules
The integration ships nine Elastic Security detection rules: six that need only Stealed data and three that correlate Stealed data with your own sign-in and endpoint logs. They are not enabled automatically: add the ones you need from **Security** > **Rules** > **Add Elastic rules** and enable them. All of them use `event.ingested` as their timestamp override, because `@timestamp` holds Stealed's own last-seen time (or, for machines, the daily snapshot time).

| Rule | Type | Severity | Detects |
|---|---|---|---|
| `Stealed: New Internal Credential Exposure` | Query | High | An internal-scope credential for a staff-facing service (enterprise accounts, internal applications, back office). Alerts once per account for 7 days |
| `Stealed: Credential Dump Spike` | Threshold | Medium | 25 or more distinct leaked credentials for one email domain within 24 hours |
| `Stealed: New Infostealer Family Observed` | New terms | Low | A stealer family not seen in the last 14 days |
| `Stealed: Leak From a New Country` | New terms | Low | Infected machines from a country not seen in the last 14 days |
| `Stealed: Internal Credential Exposed on a New Third-Party Domain` | New terms | Medium | An internal-scope credential exposed on a third-party domain not seen in the last 14 days |
| `Stealed: Compromised Internal Machine With Live Session Cookies` | Query | Critical | An internal compromised machine whose stolen data still includes live session cookies. Alerts once per machine for 7 days |
| `Stealed: Successful Sign-In for an Account With Leaked Credentials` | Indicator match | High | A successful sign-in in your identity logs for an internal account that Stealed reports as leaked. Alerts once per account for 24 hours |
| `Stealed: Sign-In From the Public IP of an Infected Machine` | Indicator match | Critical | A successful sign-in whose source IP is the public IP of an infected machine (private and reserved ranges ignored). Alerts once per source IP for 24 hours |
| `Stealed: Managed Endpoint Reported as Infostealer-Compromised` | Indicator match | Medium | Endpoint telemetry from a host whose name matches an internal compromised machine. Exact, case-sensitive match on `host.name`. Alerts once per host for 7 days |

The three indicator match rules read their events from your own logs. Their index patterns list common sources (Okta, Entra ID sign-in logs, Google Workspace, Microsoft 365, AWS CloudTrail and system authentication logs for the sign-in rules; Elastic Defend, Windows and system logs for the endpoint rule), so edit the patterns to the sources you actually collect. The rules can only match when those logs are present. The sign-in rules compare against `user.email` (or a `user.name` that holds the email) and `source.ip`, so they work best with sources that fill those ECS fields.

The first time the integration collects history, the rules that look for new values (families, countries, domains) alert on every value, because there is no history yet. Review and close those first alerts. Because the package includes security rules, it declares the `security` capability: on Elastic Cloud Serverless it is only available in Security projects.

## Troubleshooting
- No data is collected and the Elastic Agent input reports an error that starts with `GET /leaks/details` (visible in the Elastic Agent logs and the integration health status in Fleet, not as a document): the API returned a non-200 response. A 401 means the API key is missing or invalid, and a 403 means the key does not allow the operation.
- The `machine` data stream reports an error with HTTP 403 in the Elastic Agent logs: the machines feature may not be enabled for your plan, or the machine quota of your workspace is zero. Contact Stealed.
- The `machine` data stream reports an error with HTTP 429 in the Elastic Agent logs: the daily or monthly quota for the machine routes was reached. The `Retry-After` response header says when it resets.
- The Elastic Agent input reports `restricted_sample`: the API flagged the response as a restricted sample (`preview`, `teaser` or `redacted`), which it returns when the organization does not have full access. The integration does not index these responses. Check the plan, the validated assets and the API key scope.
- Few or no rows although leaks exist in the Stealed dashboard: the API only returns data for validated assets. The API can also return a restricted sample (capped rows and redacted identities) when the organization does not have full access.
- Rate limiting: the API allows 60 requests per minute, 5,000 per hour and 100,000 per day for each API key.
- Version conflicts (HTTP 409) in the Elastic Agent output metrics for `leak` or `keyword_leak`: each run re-reads the last day collected, and rows that were already indexed are rejected as duplicates. This is expected and does not lose data.
- Events tagged `stealed_password_not_indexed`: the API returned a password value that was neither a 12-hex fingerprint nor a clear-text value returned on purpose (for example the `hidden` format). The value is dropped and replaced by `<redacted>` in `event.original`.
- Clear-text retrieval is enabled but passwords are still fingerprints: the API does not fail the request in this case. Rows stay masked when the key lacks the `leaks:secrets` scope or when the credential's domain has not proved DNS ownership in Stealed (the API gives the reason in a `password_lock_reason` response field, which is only visible with the request tracer). Check `stealed.leak.password.format` and filter on the tag `stealed_clear_text_password` to see which rows came back in clear.
- Passwords are not shown in clear: unless **Retrieve clear-text passwords** is enabled, the API only returns password fingerprints. When it is enabled, rows whose domain is not DNS-verified in Stealed still come back as fingerprints (`stealed.leak.password.locked` is `true`).

## Performance and scaling
Each page returns up to 200 rows, and each data stream is limited to about one request every three seconds, so that the three data streams together stay under the 60 requests per minute allowed for one API key. The `leak` and `keyword_leak` data streams request a date window, so the volume follows the number of newly discovered credentials. The `machine` data stream re-reads the whole inventory on every run, so its request count grows with the number of compromised machines.

For more information on architectures that can be used for scaling this integration, check the [Ingest Architectures](https://www.elastic.co/docs/manage-data/ingest/ingest-reference-architectures) documentation.

## Reference

### Inputs used
{{/* All inputs used by this package will be automatically listed here. Do not modify this section. */}}
{{ inputDocs }}

### API usage
These APIs are used with this integration:
* `GET /leaks/details`: deduplicated credential leaks (`leak` data stream).
* `GET /leaks/keyword/search`: leaks matching your active keywords (`keyword_leak` data stream).
* `GET /api/v1/machines`: compromised machine inventory (`machine` data stream).

### Vendor documentation links
- [Stealed API documentation](https://docs.stealed.io/api)
- [Stealed OpenAPI specification](https://api.stealed.io/openapi.json)

### Data streams

#### leak

The `leak` data stream provides one event per leaked credential that matches your validated assets.

##### leak fields

{{ fields "leak" }}

##### leak sample event

{{ event "leak" }}

#### keyword_leak

The `keyword_leak` data stream provides one event per leaked credential that matches one of your active keywords.

##### keyword_leak fields

{{ fields "keyword_leak" }}

##### keyword_leak sample event

{{ event "keyword_leak" }}

#### machine

The `machine` data stream provides one event per compromised machine, as a full inventory snapshot on every run.

##### machine fields

{{ fields "machine" }}

##### machine sample event

{{ event "machine" }}

{{/* Export ILM Policies
     This accepts a list of data stream names as arguments and documents one policy
     per data stream. If no arguments are provided, data streams are auto-discovered by
     scanning for data_stream/<name>/elasticsearch/ilm/ directories and
     data_stream/<name>/lifecycle.yml files (lifecycle.yml takes precedence when both exist).

     If there are no policies defined, this renders as an empty string (no heading).
*/}}
{{ ilm }}

{{/* Export Transforms
     This will export the transforms used by this integration.
     If there are no transforms defined, this renders as an empty string (no heading).
*/}}
{{ transform }}

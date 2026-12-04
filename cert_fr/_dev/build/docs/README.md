{{- generatedHeader }}
# CERT-FR Integration for Elastic

## Overview

The CERT-FR integration collects the publications of [CERT-FR](https://www.cert.cyber.gouv.fr), the French government computer emergency response team operated by ANSSI. It ingests security advisories, security alerts, threat reports and weekly news bulletins so they can be searched, correlated with your own CVE inventory and used in vulnerability management workflows.

CERT-FR content is public and published in French. It is released under the [Licence ouverte 2.0](https://github.com/etalab/licence-ouverte/blob/master/LO.md); attribution to CERT-FR / ANSSI is required when you reuse it.

### Compatibility

This integration collects from the public CERT-FR portal at `https://www.cert.cyber.gouv.fr`. The legacy host `www.cert.ssi.gouv.fr` only redirects to the current one. No account, API key or subscription is required. The integration requires Kibana 9.5.0 or later, because of the bundled dashboard.

### How it works

Elastic Agent polls the portal with the CEL input. No authentication is used.

- `advisory` and `alert`: the agent downloads the portal index (`/avis/json/` or `/alerte/json/`), which lists every reference with its last revision date, and then fetches the full JSON document of each reference that is new or whose revision date is newer than the last collected one. A revised advisory or alert is therefore collected again as a new document.
- `publication`: CERT-FR offers no JSON API for threat reports and bulletins, so the agent reads the RSS feeds (`/cti/feed/` and `/actualite/feed/`). Each RSS item is sent as raw XML and parsed by the ingest pipeline. An item is collected again when its content changes.

## What data does this integration collect?

The integration collects the following types of data:

* `advisory`: security advisories (AVI) listing the affected products, CVE identifiers, risks and vendor advisories.
* `alert`: security alerts (ALE) about critical or actively exploited vulnerabilities, with their revision history and closure date.
* `publication`: threat reports (CTI) and weekly news bulletins (ACT).

Hardening guides (DUR) and indicator-of-compromise publications (IOC) are not collected: they are published rarely or no longer published.

### Supported use cases

- Track new and updated vulnerability advisories and alerts that affect your vendors and products.
- Match the `vulnerability.id` field against the CVEs found in your environment.
- Follow threat reports and weekly bulletins published by the French national CERT.
- Filter on SCADA and industrial control system advisories with the `scada` tag.
- Get an overview with the `[CERT-FR] Overview` dashboard: advisory and alert trends, top affected vendors and risk types, open and closed alerts, and the latest alerts and publications.

## What do I need to use this integration?

- A running Elastic Agent that can reach `https://www.cert.cyber.gouv.fr` over HTTPS (port 443). Use the proxy setting if your agents reach the Internet through a proxy.
- No credentials are needed.

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html). You can install only one Elastic Agent per host.

Elastic Agent polls the CERT-FR portal and ships the data to Elastic, where the events are processed by the integration's ingest pipelines.

### Set up steps in CERT-FR

No set up is required on the CERT-FR side. The API and the RSS feeds are public and unauthenticated.

#### Vendor resources
- [CERT-FR RSS feeds](https://www.cert.cyber.gouv.fr/flux-rss/)
- [CERT-FR API documentation](https://www.cert.cyber.gouv.fr/openapi)
- [CERT-FR legal notice and licence](https://www.cert.cyber.gouv.fr/mentions-legales/)

### Set up steps in Kibana

1. In Kibana, go to **Management > Integrations** and search for **CERT-FR**.
2. Select **Add CERT-FR**.
3. Keep the default **CERT-FR base URL** (`https://www.cert.cyber.gouv.fr`) unless you reach the portal through a mirror.
4. Enable the data streams you need and review their settings:

| Setting | Data streams | Default | Description |
|---------|--------------|---------|-------------|
| CERT-FR base URL | all | `https://www.cert.cyber.gouv.fr` | Base URL of the portal. |
| Interval | all | `1h` | How often the portal is polled. The portal refreshes about hourly, so shorter intervals return nothing new. |
| Initial interval | `advisory`, `alert` | `720h` (advisory), `8760h` (alert) | On the first run, only references revised within this period are collected. The portal holds about 17,800 advisories and about 400 alerts going back to 2000. |
| Batch size | `advisory`, `alert` | `50` | Maximum number of detail documents fetched per run. The remaining references are collected on the following runs. |
| Publication types | `publication` | `cti`, `actualite` | RSS feeds to collect. |
| HTTP client timeout | all | `60s` | Request timeout. The advisory index is about 3.7 MB. |
| Proxy URL | all | none | HTTP proxy used to reach the portal. |
| SSL configuration | all | none | TLS settings for the HTTP client. |
| Tags | all | `forwarded`, `cert_fr` | Tags added to every event. |
| Preserve original event | all | `false` | Keep the raw document in `event.original`. |
| Enable request tracing | all | `false` | Log HTTP requests and responses locally for debugging. Do not leave it on in production. |
| Processors | all | none | Processors applied by the agent before parsing. |

5. Save the integration and add it to an agent policy.

### Validation

1. In Kibana, open **Discover** and select the `logs-cert_fr.*` data views.
2. Check that documents are present, for example `data_stream.dataset: "cert_fr.advisory"`.
3. On the first run, advisories and alerts are collected oldest first, up to the batch size (50 by default) per interval, so the initial backlog is caught up over several intervals.

## Troubleshooting

- No data is collected: verify that the agent can reach `https://www.cert.cyber.gouv.fr` and, if you use a proxy, that the proxy URL is correct. Enable request tracing temporarily to see the requests.
- Error events with "not JSON" or "not RSS": the portal returned an HTML page, for example a maintenance or not-found page. Unknown references are answered with a redirect to an HTML page rather than HTTP 404.
- An advisory or alert reference is skipped: a reference that the portal cannot serve is retried on 3 consecutive intervals and then skipped, so that the following references are not blocked. The skip is indexed as an error document with the message "skipping reference after 3 consecutive failed attempts" (search for `error.message`).
- One publication feed fails: each feed is fetched independently. A failing feed produces an error document for that feed, and the other feed is still collected. When the failing feed recovers, items already collected and unchanged are not re-ingested, while new or changed items are collected normally.
- Transient HTTP/2 errors from the portal: these are retried on the next interval and need no action.
- Duplicated documents after a restart: documents have an identifier derived from their content, so identical content is not indexed twice. A revised document is indexed as a new document.
- Dates look rounded to midnight: the portal only publishes dates, not times.

## Performance and scaling

The advisory index is about 3.7 MB and is downloaded on every run of the `advisory` data stream, because the portal does not compress responses or support filtering. Keep the interval at 1 hour or more. Reduce the batch size to spread the first collection over more runs.

For more information on architectures that can be used for scaling this integration, check the [Ingest Architectures](https://www.elastic.co/docs/manage-data/ingest/ingest-reference-architectures) documentation.

### Limitations

- The portal only provides revision dates, not times. A second revision of the same reference on the same day as the first collected revision is not detected.
- The source has no CVSS score or severity. Use the `cert_fr.risks` field and enrich with an external score if you need one.
- RSS descriptions of the `publication` data stream are truncated by the portal to about 300 characters.
- `cert_fr.affected_systems` is stored as flattened sub-fields, so the pairing of a vendor with its product is not preserved across several entries.
- Content is in French.

## Reference

### Inputs used
{{ inputDocs }}

### API usage

These endpoints of the public CERT-FR portal are used by this integration:

* `GET /avis/json/`: index of all advisories.
* `GET /avis/{reference}/json/`: one advisory.
* `GET /alerte/json/`: index of all alerts.
* `GET /alerte/{reference}/json/`: one alert.
* `GET /cti/feed/`: RSS feed of threat reports.
* `GET /actualite/feed/`: RSS feed of weekly news bulletins.

### Vendor documentation links
- [CERT-FR portal](https://www.cert.cyber.gouv.fr)
- [CERT-FR API documentation](https://www.cert.cyber.gouv.fr/openapi) and [OpenAPI specification](https://www.cert.cyber.gouv.fr/openapi.json)
- [CERT-FR RSS feeds](https://www.cert.cyber.gouv.fr/flux-rss/)

### Data streams

#### advisory

The `advisory` data stream provides security advisories (AVI). Each document is one revision of an advisory. `@timestamp` is the date of the last revision, `event.start` the date of the first publication, and `event.id` the CERT-FR reference. The `scada` tag marks advisories that concern industrial control system vendors.

##### advisory fields

{{ fields "advisory" }}

##### advisory sample event

{{ event "advisory" }}

#### alert

The `alert` data stream provides security alerts (ALE). Each document is one revision of an alert. `event.end` is set and `cert_fr.closed` is `true` once CERT-FR closes the alert. `cert_fr.updated` is `true` when the title carries the update marker.

##### alert fields

{{ fields "alert" }}

##### alert sample event

{{ event "alert" }}

#### publication

The `publication` data stream provides threat reports (CTI) and weekly news bulletins (ACT) from the RSS feeds. `cert_fr.type` holds the publication type. `@timestamp` is the original publication date, which does not change when a publication is updated. An update is visible in `cert_fr.updated` and `cert_fr.update_date`.

##### publication fields

{{ fields "publication" }}

##### publication sample event

{{ event "publication" }}

{{ ilm }}

{{ transform }}

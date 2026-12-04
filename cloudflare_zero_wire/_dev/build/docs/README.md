{{- generatedHeader }}
# Cloudflare Zero Wire Integration for Elastic

## Overview

The Cloudflare Zero Wire integration collects the briefings published in [Zero Wire](https://radar.cloudflare.com/security/zero-wire), the Cloudflare Radar hub for urgent vulnerabilities and threats. Each briefing separates confirmed facts, open questions, remediation and operational context, and links to vendor advisories, CVE records and other evidence.

This is vulnerability and threat context, not a log source. It is useful to enrich and prioritise vulnerability work in Elastic Security.

This integration is a community integration and is not affiliated with, endorsed by or supported by Cloudflare.

### Compatibility

This integration requires Kibana 9.5.0 or later. It reads the public Zero Wire RSS 2.0 feed. Cloudflare does not document this feed, so its format and availability can change without notice.

### How it works

Elastic Agent polls the feed with the CEL input at the configured interval. No authentication is needed. The feed has no pagination and no time filter, so every poll returns all briefings; the integration remembers the `guid` values of the last feed it saw and only publishes briefings whose `guid` was not seen before. The `guid` has the form `<slug>@<YYYY-MM-DD>` and its date follows the latest update of the briefing, so an updated briefing is expected to be published again as a new event (this behaviour is inferred from the feed and not documented by Cloudflare).

## What data does this integration collect?

The integration collects one event per Zero Wire briefing, with:

- Title, link, author and publication date (`@timestamp`), and the plain-text summary (RSS `description`) in `message` and `cloudflare_zero_wire.summary`.
- The triage state (`Needs attention` or `Reference`) in `cloudflare_zero_wire.triage_state`, the action label (for example `Prioritize patching`) in `status_label`, and the other RSS category tags in `cloudflare_zero_wire.topics`.
- The CVE identifiers cited as categories, as `vulnerability.id`. Briefings without a CVE (for example incident briefings) have no `vulnerability.id`.
- The date the briefing was last checked.
- The whole briefing as plain text in `cloudflare_zero_wire.content_text` (full-text searchable), and its sections as separate fields: `what_happened`, `why_it_matters`, `who_should_investigate`, `recommended_actions`, `cloudflare_coverage` and `service_status`. Code blocks in a briefing are kept in `content_text` as flattened text.
- The update chronology (`chronology`, `first_published`, `last_updated`), and the evidence blocks with their links (`evidence`, `evidence_links`, `references`, `vendor_advisory_urls`); the references are also added to `event.reference`. The entries of `chronology`, `evidence` and `evidence_links` are indexed as flattened arrays: the position in the arrays is preserved, but a search cannot pair the date with the text (or the section with the URL) of one entry. Only links in the "Evidence and sources" section and the closing paragraph are extracted; evidence headings that contain inline markup are skipped.
- The CISA KEV paragraph (`cisa_kev_note`) with a derived `cisa_kev_status` (`listed`, `not_listed` or `unknown`), and the exploit evidence paragraph (`exploit_evidence`) with a derived `exploitation_status` (`observed`, `not_established` or `unknown`). Both statuses are phrase-matching heuristics on free text: a positive phrase such as "added to" or "reports exploitation" does not count when a negation precedes it in the same clause, and anything the phrases do not recognise stays `unknown`. They can be wrong for unusual wording, so read the text fields before acting on them. See the field descriptions for the phrases used.
- The CVSS base score and version (`vulnerability.score.*`) when a single-CVE briefing states them explicitly.
- The optional "Assess your exposure with an agent" prompt in `cloudflare_zero_wire.agent_prompt` (with `has_agent_prompt`): only the `<pre>` block that follows that heading is stored, truncated to 16000 characters and not indexed for search. It is untrusted third-party text kept as data only; never run it automatically or feed it to an agent without review.
- The raw HTML (`cloudflare_zero_wire.content_html`) is not stored by default. It is kept only as a fallback when the body is empty, no text could be extracted, or the extraction failed (in that case the event has `error.message` and the tag `cloudflare_zero_wire_extraction_failure`). If **Preserve original event** is enabled, `event.original` keeps the full feed item as JSON, including the HTML.

### Supported use cases

- Correlate the CVE identifiers in briefings with vulnerability findings in your environment.
- Keep the advisory text and its remediation guidance searchable next to your security data.

## What do I need to use this integration?

- An Elastic Agent that can reach `https://radar.cloudflare.com` over HTTPS (TCP 443).
- No Cloudflare account or credentials.

## How do I deploy this integration?

### Agent-based deployment

Elastic Agent must be installed. For more details, check the Elastic Agent [installation instructions](https://www.elastic.co/guide/en/fleet/current/elastic-agent-installation.html). You can install only one Elastic Agent per host.

### Set up steps in Cloudflare

Nothing needs to be configured at Cloudflare. The feed is public.

### Set up steps in Kibana

1. In Kibana, go to **Management > Integrations** and search for **Cloudflare Zero Wire**.
2. Select **Add Cloudflare Zero Wire**.
3. Keep the default **Feed URL** (`https://radar.cloudflare.com/security/zero-wire/rss`) unless you use a mirror.
4. Set the **Interval**. At the time of writing the feed is served with a short cache lifetime and only a few briefings are published per week, so the default of `1h` is enough.
5. Set a proxy, TLS settings or a request timeout under the advanced options if your network needs them.
6. Save the integration to an agent policy.

### Validation

1. Wait for the first interval to elapse.
2. In **Discover**, search the `logs-cloudflare_zero_wire.briefing-*` data view. You should see one document per briefing in the feed.
3. Check that `cloudflare_zero_wire.triage_state` and `cloudflare_zero_wire.content_text` are populated. `vulnerability.id` is only set for briefings that cite a CVE.

## Dashboards

The integration ships the `[Logs Cloudflare Zero Wire] Threat Briefing Command Center` dashboard, built on ES|QL over `logs-cloudflare_zero_wire.briefing-*`:

- Overview: briefings that need attention, exploitation observed, CISA KEV listed, distinct CVEs, highest CVSS and stale briefings.
- Prioritization: a briefing priority queue and breakdowns by exploitation status, KEV status and recommended action.
- Threat landscape: briefings over time by status, the most frequent topics and how often guidance is updated.
- Analyst workbench: the briefing list, briefings with an agent prompt, and evidence coverage.

Controls at the top filter by KEV status, exploitation status, status label, topic and triage state. The CISA KEV and exploitation statuses are text heuristics (see above), so treat `unknown` as "not determined", not as "not exploited". The dashboard needs Kibana 9.5 or later.

## Troubleshooting

- No data is collected: check that the agent host can reach `radar.cloudflare.com` on port 443 and review the agent logs for events with `error.message`.
- HTTP 403 errors: Cloudflare may protect `radar.cloudflare.com` with a bot challenge, especially from datacenter addresses. The error event contains the HTTP status.
- `response is not a valid RSS 2.0 feed`: the URL returned something that is not the feed, such as a challenge page or an Atom document. Check the **Feed URL**.
- An updated briefing does not appear again: the integration detects updates through a new `guid`. If Cloudflare edits a briefing without changing its `guid`, the change is not collected.
- Duplicate events after a policy change: the remembered `guid` values are lost when the input is reconfigured, so briefings can be collected again.

## Performance and scaling

The integration makes one small HTTP request per interval. For more information on architectures that can be used for scaling this integration, check the [Ingest Architectures](https://www.elastic.co/docs/manage-data/ingest/ingest-reference-architectures) documentation.

## Reference

### Inputs used

{{ inputDocs }}

### API usage

These endpoints are used with this integration:

- `GET https://radar.cloudflare.com/security/zero-wire/rss`: the public Zero Wire RSS feed. Zero Wire has no API.

### Vendor documentation links

- [Zero Wire](https://radar.cloudflare.com/security/zero-wire)
- [Introducing Zero Wire](https://blog.cloudflare.com/zero-wire)

### Data streams

#### briefing

The `briefing` data stream provides one event per Zero Wire briefing.

##### briefing fields

{{ fields "briefing" }}

##### briefing sample event

{{ event "briefing" }}

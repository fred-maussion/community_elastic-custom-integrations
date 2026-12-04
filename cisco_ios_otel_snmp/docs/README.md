# Cisco IOS OTel SNMP

Collect metrics from **Cisco IOS** devices via SNMP v2c or v3 using the
OpenTelemetry Collector [`snmpreceiver`](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/receiver/snmpreceiver).

Profile: **cisco_ios_generic** — targets any Cisco IOS device without
assuming a specific hardware model. Optional OID groups (environment, CRC errors)
degrade gracefully when a device doesn't expose the corresponding MIBs.

## Compatibility

- **Cisco IOS**: 12.4+
- **SNMP**: v2c and v3 (see [SNMP v3](#snmp-v3))
- **Elastic Agent**: requires OTel input support (Kibana ≥ 9.5.0)

## Metrics collected

| Group | Requirement | MIBs |
|---|---|---|
| System uptime | Required | SNMPv2-MIB |
| Interface identity / status | Required | IF-MIB, IF-X-MIB |
| Interface traffic (64-bit + 32-bit fallback) | Required | IF-X-MIB, IF-MIB |
| Interface errors & discards | Required | IF-MIB |
| CPU utilization (Rev + legacy OIDs) | Expected | CISCO-PROCESS-MIB |
| Memory utilization | Expected | CISCO-MEMORY-POOL-MIB |
| CRC / FCS errors | Optional | EtherLike-MIB |
| Temperature / fan / power supply | Optional | CISCO-ENVMON-MIB |

## Understanding missing metrics

Some metrics may not appear for your device. This is expected and tells you
something useful about the device's SNMP capabilities:

| Metric group | Absent because… |
|---|---|
| `cisco.interface.in.octets` (64-bit) | Device only supports 32-bit IF-MIB counters; use the `.32bit` variant |
| `cisco.cpu.utilization.*` (no `.legacy`) | Rev OIDs present — device is IOS 12.2(33)+; discard the `.legacy` metrics |
| `cisco.cpu.utilization.*.legacy` (no non-legacy) | Device runs older IOS; use `.legacy` metrics for CPU |
| `cisco.env.temperature` / `cisco.env.fan.*` / `cisco.env.psu.*` | Device doesn't implement CISCO-ENVMON-MIB |
| `cisco.interface.fcs.errors` | Device doesn't implement EtherLike-MIB |

## Setup

### Prerequisites

1. SNMP access to the device from the Elastic Agent host (UDP 161 reachable).
2. A read-only SNMP v2c community string, or an SNMP v3 user, configured on the device.
3. Elastic Agent with OTel input support deployed.

### Cisco device SNMP configuration (minimal)

```
snmp-server community <community-string> RO
snmp-server enable traps
```

### Agent policy configuration

In Fleet, add the **Cisco IOS OTel SNMP** integration. It has two inputs, one per
SNMP version. Enable the input that matches your devices, or both if you have a mix:

| Input | Use for |
|---|---|
| **Cisco IOS OTel SNMP v2c Metrics** | Devices polled with a v2c community string |
| **Cisco IOS OTel SNMP v3 Metrics** | Devices polled with an SNMP v3 user |

Each input has its own device list and credentials, so v2c and v3 devices can run side
by side in one integration policy. A device must appear in only one input.

**Dataset name.** All metrics, from both inputs, belong in the `cisco_ios_otel_snmp` dataset
(data stream `metrics-cisco_ios_otel_snmp.otel-<namespace>`), which is what the dashboard
reads. Both inputs default to it. When you add an input, check that **Dataset name**
shows `cisco_ios_otel_snmp`, and set it if it shows anything else (for example
`cisco_ios_otel_snmp_v3`). Fleet does not let you change the dataset afterwards without
creating a new integration policy.

Settings common to both inputs:

| Variable | Value |
|---|---|
| Target Device Hosts | IP addresses or hostnames of the devices, one per line |
| Collection Interval | `60s` (recommended start) |

v2c input only:

| Variable | Value |
|---|---|
| SNMP v2c Community String | Your read-only community string |

For the SNMP v3 input, see [SNMP v3](#snmp-v3).

## Troubleshooting

### Diagnosing missing metrics

If CPU, memory, or environment metrics are absent, or the device hostname is not
appearing, run these two targeted checks from any host that can reach the device
over UDP 161.

**Check 1 — device sysName (identity)**

```bash
snmpget -v2c -c <community> <device-ip> 1.3.6.1.2.1.1.5.0
# SNMP v3 (authentication and encryption):
snmpget -v3 -l authPriv -u <user> -a SHA -A <auth_password> -x AES -X <priv_password> <device-ip> 1.3.6.1.2.1.1.5.0
```

**Check 2 — Cisco enterprise OIDs (CPU/memory/environment access)**

```bash
snmpwalk -v2c -c <community> <device-ip> 1.3.6.1.4.1.9.9.109.1.1.1
```

| Result | Meaning |
|---|---|
| Returns a value | OID accessible; if still absent in Elastic, open an issue |
| `No Such Object` | Device doesn't implement that MIB — absence is expected |
| `noAccess` or timeout on enterprise OIDs | Community string restricted to standard MIBs — broaden the SNMP view on the device |
| Timeout on sysName | Device not reachable on UDP 161 (unlikely if other metrics flow) |

## SNMP v3

Enable the **SNMP v3 Metrics** input and set:

| Variable | Description |
|---|---|
| SNMP v3 User | User name configured on the device |
| SNMP v3 Security Level | `auth_priv` (authentication and encryption), `auth_no_priv` (authentication only) or `no_auth_no_priv` |
| SNMP v3 Authentication Protocol / Password | MD5, SHA, SHA-224, SHA-256, SHA-384 or SHA-512, and its password. Required for `auth_priv` and `auth_no_priv`. For `no_auth_no_priv` enter any value, it is not used |
| SNMP v3 Privacy Protocol / Password | DES, AES (128-bit), AES-192, AES-256, AES-192 (Cisco) or AES-256 (Cisco), and its password. Required for `auth_priv`. For the other levels enter any value, it is not used |

The passwords are stored as Fleet secrets. All devices listed in the input's
**Target Device Hosts** are polled with the same user, so create the same user on each
device. Devices that use a different user or SNMP version go in a separate input.
The protocols and passwords must match the user on the device exactly.

### Cisco device SNMP v3 configuration (minimal)

```
snmp-server view NOC-VIEW iso included
snmp-server group NOC-GROUP v3 priv read NOC-VIEW
snmp-server user NOC-USER NOC-GROUP v3 auth sha <auth_password> priv aes 128 <priv_password>
```

The `priv aes 128` option corresponds to **AES** in the integration. IOS releases
differ in which stronger algorithms they support, so check your release before
choosing SHA-256 or AES-256.

If no data arrives after switching to v3, run the `snmpget -v3` check from the
troubleshooting section. A timeout usually means a wrong user, wrong password or
mismatched algorithm, because the device silently drops v3 requests it cannot
authenticate.

### Helper files

Scripts and reference files for checking a device before deploying (an SNMP
capability discovery script, an OID mapping and a standalone collector config) are
kept outside the package in the
[`cisco_ios_otel_snmp_contrib`](https://github.com/fred-maussion/community_elastic-custom-integrations/tree/main/cisco_ios_otel_snmp_contrib)
folder of the source repository.

## Exported fields

This is an OpenTelemetry input package, so metrics are not declared as ECS package
fields. They are stored under the `metrics.` prefix (for example
`metrics.cisco.cpu.utilization.5min`) in the `metrics-cisco_ios_otel_snmp.otel-*` data stream.

### Resource attributes

| Attribute | Source | Description |
|---|---|---|
| `host.name` | sysName (`1.3.6.1.2.1.1.5.0`), falls back to the polled address | Device name |
| `server.address` | "Target Device Hosts" setting | Address that was polled, to tell devices apart |
| `host.type` | sysDescr (`1.3.6.1.2.1.1.1.0`) | Platform and IOS version string |
| `net.host.object_id` | sysObjectID (`1.3.6.1.2.1.1.2.0`) | Vendor object ID |

### Metric attributes

| Attribute | Used by | Description |
|---|---|---|
| `if.name`, `if.description`, `if.alias`, `if.type` | Interface metrics | Interface short name, description, operator label and IANA ifType |
| `cpu.index` | CPU metrics | CPU table row (usually the chassis or stack member) |
| `memory.pool.name` | Memory metrics | Memory pool (for example Processor, I/O) |
| `env.temp.sensor`, `env.fan.sensor`, `env.psu.sensor` | Environment metrics | Sensor name |

### Metrics

| Metric | Type | Unit | Description |
|---|---|---|---|
| `cisco.system.uptime` | gauge | cs | sysUpTime, in centiseconds |
| `cisco.interface.admin.status` | gauge | 1 | ifAdminStatus: 1=up, 2=down, 3=testing |
| `cisco.interface.oper.status` | gauge | 1 | ifOperStatus: 1=up, 2=down, 3=testing, 4=unknown, 5=dormant, 6=notPresent, 7=lowerLayerDown |
| `cisco.interface.speed` | gauge | Mbit/s | ifHighSpeed |
| `cisco.interface.in.octets`, `cisco.interface.out.octets` | cumulative sum | By | 64-bit interface octet counters (ifHCInOctets / ifHCOutOctets) |
| `cisco.interface.in.octets.32bit`, `cisco.interface.out.octets.32bit` | cumulative sum | By | 32-bit fallback counters, wrap at about 4 GB |
| `cisco.interface.in.errors`, `cisco.interface.out.errors` | cumulative sum | {packet} | Interface errors |
| `cisco.interface.in.discards`, `cisco.interface.out.discards` | cumulative sum | {packet} | Interface discards |
| `cisco.interface.fcs.errors`, `cisco.interface.align.errors` | cumulative sum | {packet} | FCS and alignment errors (EtherLike-MIB) |
| `cisco.cpu.utilization.5sec`, `.1min`, `.5min` | gauge | 1 | CPU utilization, 0-100 (cpmCPUTotal\*Rev) |
| `cisco.cpu.utilization.5sec.legacy`, `.1min.legacy`, `.5min.legacy` | gauge | 1 | CPU utilization, 0-100, for devices without the Rev OIDs (cpmCPUTotal5sec / 1min / 5min) |
| `cisco.memory.used`, `cisco.memory.free`, `cisco.memory.largest_free` | gauge | By | Memory pool usage (CISCO-MEMORY-POOL-MIB) |
| `cisco.env.temperature`, `cisco.env.temperature.threshold` | gauge | Cel | Temperature and its threshold (CISCO-ENVMON-MIB) |
| `cisco.env.temperature.state`, `cisco.env.fan.state`, `cisco.env.psu.state` | gauge | 1 | Sensor state: 1=normal, 2=warning, 3=critical, 4=shutdown, 5=notPresent, 6=notFunctioning |
| `cisco.env.psu.source` | gauge | 1 | Power supply source: 1=unknown, 2=AC, 3=DC, 4=external, 5=internal redundant |

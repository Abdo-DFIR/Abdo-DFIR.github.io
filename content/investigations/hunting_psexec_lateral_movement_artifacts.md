---
title: Hunting PsExec Lateral Movement Artifacts
slug: hunting-psexec-lateral-movement-artifacts
date: 2026-12-04
category: Threat Hunting
summary: A threat-hunting investigation using Splunk to identify suspicious ingress tool transfer activity on a Windows endpoint. 
tags: [Threat Hunting, Command and Control]
tools: [Splunk, SPL, Sysmon, Powershell, MITRE ATT&CK]
attack: [T1105]     
labSource:  SOC 201 Lab (TCM Security)   
labSourceUrl: https://tcm-sec.com/academy/security-operations-soc-201/
source: Lab Scenario: SOC 201 Course From TCM Security.
---

## Scenario

## Key Findings
:::callout Key Findings
- abc
:::

## Environment & Tools
- Operating System: Windows 10/11 Enterprise.
- Telemetry Collection: Sysmon.
- SIEM Platform: Splunk Enterprise.
- Log Sources: Sysmon & Security Event Logs.

## Hunting Overview
:::callout Questions to Answer
### What are we hunting for?

### Where can we find this data?

### How can we analyze this data?
:::

## Hunting & Analysis
Building on the [previous investigation](/investigations/hunting-suspicious-command-execution-artifacts/), this hunt investigates suspicious network activity, downloaded files, and their execution.

The investigation is divided into 4 stages, covering network activity, file transfers, file creation, and execution.

---

### Stage 1: 

---

## MITRE ATT&CK Mapping
| Observed Activity | Tactic | Technique |
|---|---|---|

## Timeline (UTC)
:::timeline
:::

## Response actions

## Findings
| Type | Value | Notes |
|---|---|---|

## Conclusion

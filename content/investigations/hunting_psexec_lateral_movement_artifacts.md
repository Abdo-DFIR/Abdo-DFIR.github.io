---
title: Hunting PsExec Lateral Movement Artifacts
slug: hunting-psexec-lateral-movement-artifacts
date: 2026-12-04
category: Threat Hunting
summary: A threat-hunting investigation using Splunk to identify suspicious PsExec-based lateral movement activity across Windows endpoints.
tags: [Threat Hunting, Lateral Movement, PsExec]
tools: [Splunk, SPL, Sysmon, MITRE ATT&CK, PsExec]
attack: [T1021, T1543, T1559, S0029]      
labSource:  SOC 201 Course Labs – TCM Security  
labSourceUrl: https://tcm-sec.com/academy/security-operations-soc-201/
source: Lab Scenario: SOC 201 Course From TCM Security.
---

## Scenario
Following the suspicious activities identified during the [**previous investigation**](http://localhost:4173/investigations/hunting-suspicious-command-execution-artifacts/), 
we suspect the attacker may be attempting to move laterally across the network using **PsExec** to execute commands remotely on additional Windows hosts.
The investigation focuses on identifying suspicious service creations, remote process execution, file writes to administrative shares, 
and named pipe activity associated with PsExec-based lateral movement.

## Key Findings
:::callout Key Findings
- abc
:::

## Environment & Tools
- Operating System: Windows 10/11 Enterprise.
- Telemetry Collection: Sysmon.
- SIEM Platform: Splunk Enterprise.
- Log Sources: Sysmon, System & Security Event Logs.

## Hunting Overview
:::callout Questions to Answer
### What are we hunting for?
- Unexpected Windows service creation associated with PsExec.
- PsExec execution and suspicious remote command execution.
- File writes to `ADMIN$` shares and remote system directories.
- Named pipe activity matching PsExec communication patterns.
- Remote logon events associated with PsExec service execution.
### Where can we find this data?
- **Sysmon:** Event ID `1` (Process Creation), `3` (Network Connection), `11` (File Creation), `13` (Registry Value Set), `18` (Named Pipe Connection).
- **Windows Security:** Event ID `4624` (Successful Logon), `4688` (Process Creation), `4697` (Service Installation), `5145` (Detailed File Share Access).
- **Windows System:** Event ID `7045` (New Service Installation). `7035` (Service was started successfully)
### How can we analyze this data?
- Identify unexpected service creation and correlate them with process execution.
- Filter process creation events for `PsExec.exe`, `PSEXESVC.exe`, and suspicious child processes.
- Investigate file creation events involving `ADMIN$` shares and system directories.
- Examine named pipe activity for patterns associated with PsExec.
- Correlate authentication events and network connections to identify source and destination hosts.
:::

## Hunting & Analysis
Building on the [previous investigation](/investigations/hunting-suspicious-command-execution-artifacts/), this hunt investigates suspicious network activity, downloaded files, and their execution.

The investigation is divided into 4 stages, covering network activity, file transfers, file creation, and execution.

---

## 1. Key Differences

### Sysinternals PsExec

`PsExec.exe`

A native Windows remote administration utility developed by Microsoft Sysinternals.

- Deploys `PSEXESVC.exe` to the remote host.
- Creates and starts a Windows service named `PSEXESVC`.
- Uses SMB for file transfer and named pipes for remote command execution and communication.

### Impacket PsExec

`psexec.py`

A Python-based implementation of PsExec included in the Impacket toolkit.

- Uses SMB to access the remote administrative share (`ADMIN$`).
- Uploads the `RemComSvc` service binary, typically using a randomly generated filename.
- Creates and starts a service with a randomly generated name by default.
- Uses named pipes to handle remote command execution and standard input/output.

**DFIR Consideration:** Do not rely exclusively on fixed service or executable names when hunting for Impacket PsExec activity. Prioritize correlating service installation events, file creation in administrative shares, SMB connections, process execution, and named pipe activity.



### Stage 1: Hunting For Service Creation

```SPL
index=aa15cbf9 EventCode=7045
| table _time host ServiceName ImagePath ServiceType StartType AccountName
| sort _time
```
---

### Stage 2: Hunting for Named Pipe Activity
```SPL
index=aa15cbf9 source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational"
(EventCode=17 OR EventCode=18)
| table _time host EventCode Image ProcessId PipeName
| sort _time
```
---

### Stage 3: Hunting for Remote Process Execution

```
index=aa15cbf9 source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" EventCode=1
| search Image="*\\THybZSNv.exe" 
    OR ParentImage="*\\THybZSNv.exe"
| table _time host User Image ParentImage ProcessId ParentProcessId CommandLine SHA256
| sort _time
```
`3c2fe308c0a563e06263bbacf793bbe9b2259d795fcc36b953793a7e499e7f71`


https://www.zscaler.com/blogs/cybersecurity-best-practices/threat-hunting-psexec-lateral-movement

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

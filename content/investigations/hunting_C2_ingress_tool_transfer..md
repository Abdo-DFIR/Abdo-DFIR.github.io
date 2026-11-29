---
title: Hunting C2 Ingress Tool Transfer.
slug: hunting-c2-ingress-tool-transfer
date: 2026-11-25 
category: Threat Hunting
summary: A threat-hunting investigation using Splunk to identify suspicious Command and Control (C2) activity on Windows endpoints. 
tags: [Threat Hunting, Command and Control]
tools: [Splunk, SPL, Sysmon, Powershell, MITRE ATT&CK]
attack: [T1105]     
labSource:  SOC 201 Lab (TCM Security)   
labSourceUrl: https://tcm-sec.com/academy/security-operations-soc-201/
source: Lab Scenario: SOC 201 Course From TCM Security.
---
## Scenario
Following the suspicious activities identified during the [previous investigation](https://abdo-dfir.github.io/portfolio/investigations/hunting_suspicious_command_execution_artifacts/), 
we suspect the attacker may be establishing **Command and Control (C2)** communication with the compromised Windows endpoint to remotely interact with the system.<br>

The investigation focuses on identifying suspicious network connections, LOLBAS utilities used to transfer files, and file system artifacts related to downloaded tools and payloads.
## Environment & Tools
- Operating System: Windows 10/11 Enterprise.
- Telemetry Collection: Sysmon.
- SIEM Platform: Splunk Enterprise.
- Log Sources: Sysmon & Security Event Logs.

## Hunting Overview
:::callout Questions to answer
### What are we hunting for?
- Windows utilities downloading external payloads (`certutil`, `Invoke-WebRequest`, etc..).
- Outbound HTTP/HTTPS connections from unusual processes.
- Commands referencing external IPs or URLs.
- File creation by suspicious processes or in unusual locations.
### Where can we find this data?
- **Sysmon:** Event IDs 1, 3, and 11.
- **Windows Security:** Event ID 4688.
- **PowerShell:** Operational Logs.
### How can we analyze this data?
- Correlate process execution and command-line activity with network connections.
- Identify suspicious communications and related file creation.
:::

## Hunting & Analysis
In the [previous investigation](https://abdo-dfir.github.io/portfolio/investigations/hunting_suspicious_command_execution_artifacts/),
we identified suspicious activity involving Windows utilities. We will use these findings as a starting point for this investigation.<br>
Adversaries may use **Living off the Land Binaries** techniques to abuse legitimate Windows utilities and reduce the chances of detection.
This hunt consists of two stages:
1. **Hunting C2 Ingress Tool Transfer via LOLBAS**
2. **Hunting C2 Ingress Tool Transfer via File System Events** 

---

### Stage 1: Hunting C2 Ingress Tool Transfer via LOLBAS
First, we suspect the adversary may abuse legitimate Windows utilities listed in [LOLBAS](https://lolbas-project.github.io/) to communicate with external systems and download additional tools or payloads.<br>

![MITRE Ingress Tools](<assets/investigations/Hunting C2 Ingress Tool Transfer/1.png>)

We will focus on commonly abused utilities that can be used for **ingress tool transfer**, as described in [MITRE ATT&CK](https://attack.mitre.org/techniques/T1105/).

```SPL
index="aa15cbf9" 
    source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" EventID=1 
    Image IN ("*\\certutil.exe","*\\powershell.exe","*\\cmd.exe","*\\curl.exe","*\\ftp.exe","*\\mshta.exe", "*\\Invoke-WebRequest")
    AND (CommandLine="*http*" OR CommandLine="*https*")
    | table _time Computer, Image, CommandLine, ParentImage, ParentCommandLine
    | sort - _time
```
![Hunting tool transfer](<assets/investigations/Hunting C2 Ingress Tool Transfer/2.png>)

The results show two suspicious download commands involving **PowerShell** and **Certutil** on the compromised endpoint `WKS-4F1D.avongate.local`.

- **PowerShell:** Used `Invoke-WebRequest` to download `dghelper.dll` from `10.0.2.6` and save it under `C:\Windows\System32\`.
- **Certutil:** Used `-urlcache -split -f` to download `mimi.exe` from the same IP address and save it under `C:\Windows\System32\`.

Both commands were launched through `cmd.exe` and used the same source IP address, `10.0.2.6`.

Further investigation identified `10.0.2.6` as an internal IP address, but its actual identity and role could not be confirmed from the available telemetry.

These findings suggest potential **Ingress Tool Transfer (T1105)** activity. However, process creation events alone do not confirm successful file transfers.

The next stage examines file system events to identify evidence of the downloaded files and correlate their timestamps with the suspicious executions.

---

### Stage 2: Hunting C2 Ingress Tool Transfer via File System Events



## Reconstructed Process Execution Tree

## MITRE ATT&CK Mapping

## Timeline (UTC)
:::timeline

:::

## Response actions


## Findings

## Conclusion
CAR-2013-07-001: Suspicious Arguments
CAR-2021-05-005: BITSAdmin Download File
CAR-2021-05-006: CertUtil Download With URLCache and Split Arguments
CAR-2021-05-007: CertUtil Download With VerifyCtl and Split Arguments


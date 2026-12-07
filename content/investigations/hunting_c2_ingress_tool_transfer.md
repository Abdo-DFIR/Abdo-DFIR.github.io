---
title: Hunting Suspicious C2 Activity & Ingress Tool Transfer
slug: hunting-suspicious-c2-activity-ingress-tool-transfer
date: 2026-11-25 
category: Threat Hunting
summary: A threat-hunting investigation using Splunk to identify suspicious ingress tool transfer activity on a Windows endpoint. 
topics: [Command and Control]
tools: [Splunk, SPL, Sysmon, Powershell, MITRE ATT&CK]
attack: [T1105]     
labSource:  SOC 201 Course Labs – TCM Security  
labSourceUrl: https://tcm-sec.com/academy/security-operations-soc-201/
source: Lab Scenario: SOC 201 Course From TCM Security.
---

## Scenario
Following the suspicious activities identified during the [**previous investigation**](/investigations/hunting-suspicious-command-execution-artifacts/),
we suspect the attacker may be establishing **Command and Control (C2)** communication with the compromised Windows endpoint to remotely interact with the system.<br>
The investigation focuses on identifying suspicious network connections, LOLBAS utilities used to transfer files, and file system artifacts related to downloaded tools and payloads.

## Key Findings
:::callout Key Findings
- Suspicious network activity involving `powershell.exe` communicating with `10.0.2.6` over port `80` was identified.
- `powershell.exe` and `certutil.exe` were used to download `dghelper.dll` and `mimi.exe`.
- Both downloads referenced the internal IP `10.0.2.6`, which may have been used by the attacker to host and deliver the files.
- Both files were created in `C:\Windows\SysWOW64\`.
- `mimi.exe` was executed under the `NT AUTHORITY\SYSTEM` account.
- A registry Run key named `Updater` was configured to launch `dghelper.dll` using `rundll32.exe`.
:::

## Environment & Tools
- Operating System: Windows 10/11 Enterprise.
- Telemetry Collection: Sysmon.
- SIEM Platform: Splunk Enterprise.
- Log Sources: Sysmon & Security Event Logs.

## Hunting Overview
:::callout Questions to Answer
### What are we hunting for?
- Suspicious network connections from unusual processes.
- Windows utilities used to download tools and payloads.
- Commands referencing IP addresses or URLs.
- File creation and execution of downloaded files.
### Where can we find this data?
- **Sysmon:** Event IDs 1, 3, and 11.
- **Windows Security:** Event ID 4688.
- **PowerShell:** Operational Logs.
### How can we analyze this data?
- Correlate process creation with network connections.
- Identify suspicious download commands.
- Verify downloaded file creation and subsequent execution.
:::

## Hunting & Analysis
Building on the [previous investigation](/investigations/hunting-suspicious-command-execution-artifacts/), this hunt investigates suspicious network activity, downloaded files, and their execution.

The investigation is divided into 4 stages, covering network activity, file transfers, file creation, and execution.

---

### Stage 1: Investigating Network Activity
I started by querying Sysmon `Event ID 3`, which records network connection events and indicates network communication between systems.

```SPL
index="aa15cbf9" 
    source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" 
    EventID=3
    | table _time, Computer, User, Image, SourceIp, SourcePort, DestinationIp, DestinationPort, Protocol
```
![Suspicious Network Connection Activity](<assets/investigations/Hunting C2 Ingress Tool Transfer/4.png>)

The Sysmon `Event ID 3` results identified a TCP connection initiated by `powershell.exe` from the compromised computer (`WKS-4F1D.avongate.local`, IP address `10.0.2.7`) to the internal IP address `10.0.2.6` over port `80 (HTTP)`.<br>

The destination IP `10.0.2.6` belongs to the private IPv4 range `(10.0.0.0/8)`, meaning it is an internal address.The attacker may have used an internal machine as a server to store and deliver malicious tools to the compromised endpoint. Further investigation is needed to confirm its role.

Since `powershell.exe` was used for network communication, we will investigate whether the attacker used other Living off the Land ([LOLBAS](https://lolbas-project.github.io/)) tools to communicate and download additional payloads.

---

### Stage 2: Hunting C2 Ingress Tool Transfer 
Since we identified a possible C2-related connection, the next step is to investigate whether any Living off the Land ([LOLBAS](https://lolbas-project.github.io/)) utilities were used to communicate with other systems or download additional tools and payloads.

We will focus on commonly abused utilities that can be used for **ingress tool transfer**, as described in [MITRE ATT&CK](https://attack.mitre.org/techniques/T1105/).
![MITRE ATT&CK Ingress Tool Transfer Technique](<assets/investigations/Hunting C2 Ingress Tool Transfer/1.png>)

I started by querying Sysmon `Event ID 1` (Process Creation) and filtering for commonly abused command-line utilities to identify suspicious download commands and potential ingress tool transfer activity.

```SPL
index="aa15cbf9" 
    source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" 
    EventID=1 
    Image IN ("*\\certutil.exe","*\\powershell.exe","*\\cmd.exe","*\\curl.exe","*\\ftp.exe","*\\mshta.exe", "*\\Invoke-WebRequest")
    AND (CommandLine="*http*" OR CommandLine="*https*")
    | table _time Computer Image CommandLine ParentImage ParentCommandLine    
    | sort - _time
```

![Potential Ingress Tool Transfer Commands](<assets/investigations/Hunting C2 Ingress Tool Transfer/2.png>)

The results show two suspicious download commands involving `PowerShell` and `Certutil` on the compromised endpoint `WKS-4F1D.avongate.local`.

- **PowerShell:** Used `Invoke-WebRequest` to download `dghelper.dll` from `10.0.2.6` and save it under `C:\Windows\System32\`.
- **Certutil:** Used `-urlcache -split -f` to download `mimi.exe` from the same IP address and save it under `C:\Windows\System32\`.

Both commands were launched through `cmd.exe` and used the same source IP address, `10.0.2.6`.

The next stage examines file system events to identify evidence of the downloaded files and correlate their timestamps with the suspicious executions.

---

### Stage 3: Investigating Downloaded Files 
After identifying the suspicious download commands, I searched Sysmon `Event ID 11` to verify whether the downloaded files were created on the endpoint.

```SPL
index="aa15cbf9"
source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational"
EventID=11
(TargetFilename="*dghelper.dll"
 OR TargetFilename="*mimi.exe")
| table _time Computer User Image TargetFilename ProcessId
| sort _time
```

![Downloaded File Creation Events](<assets/investigations/Hunting C2 Ingress Tool Transfer/3.png>)

The results confirmed the creation of both files
- `dghelper.dll` was created at `22:29:50` by `powershell.exe` (PID 2748).
- `mimi.exe` was created at `22:31:19` by `certutil.exe` (PID 3244).

Although the download commands specified `C:\Windows\System32` as the destination, Sysmon recorded the files under `C:\Windows\SysWOW64`.
This is consistent with _WOW64 filesystem redirection_, where 32-bit processes accessing `System32` may be redirected to `SysWOW64`.

These events provide evidence that both files were created on the endpoint and support the earlier findings of suspicious download activity.



---

### Stage 4: Investigating Post-Transfer Execution Activity
After confirming that `dghelper.dll` and `mimi.exe` were downloaded, the next step is to examine Sysmon `Event ID 1` to determine whether they were executed on the compromised endpoint.

```SPL
index="aa15cbf9"
    source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational"
    EventID=1
    (
        Image="*mimi.exe"
        OR CommandLine="*mimi.exe*"
        OR CommandLine="*dghelper.dll*"
    )
    | table _time Computer User CommandLine ProcessId   
    | sort _time
```

![Post-Transfer Execution Activity](<assets/investigations/Hunting C2 Ingress Tool Transfer/5.png>)

The results confirmed that `mimi.exe` was executed on the compromised endpoint at `22:31:33` under `NT AUTHORITY\SYSTEM` (PID 9296).

Additionally, the attacker created a registry Run key named `Updater`, configured to execute `dghelper.dll` through `rundll32.exe` using the `MainFunc` export.

We further analyzed the suspicious command execution and registry persistence activity in the following investigations:
- [Hunting Suspicious Command Execution Artifacts](https://abdo-dfir.github.io/investigations/hunting-suspicious-command-execution-artifacts/)
- [Hunting Registry Run Key Persistence](https://abdo-dfir.github.io/investigations/hunting_registry_run_key_persistence/)



## Reconstructed Process Execution Tree
```
cmd.exe (PID 3916)
├── powershell.exe (PID 2748)
│   └── Invoke-WebRequest → dghelper.dll
│
├── reg.exe (PID 2256)
├── certutil.exe (PID 3244)
└── mimi.exe (PID 9296)
```

## MITRE ATT&CK Mapping
| Observed Activity | Tactic | Technique |
|---|---|---|
| Downloading `dghelper.dll` using PowerShell and Certutil, followed by file creation events | Command and Control | Ingress Tool Transfer ([T1105](https://attack.mitre.org/techniques/T1105/)) |
| Executing `Invoke-WebRequest` through `powershell.exe` to download `dghelper.dll` | Execution | PowerShell ([T1059.001](https://attack.mitre.org/techniques/T1059/001/)) |
| Creating the `Updater` registry Run key to execute `dghelper.dll` through `rundll32.exe` | Persistence | Registry Run Keys / Startup Folder ([T1547.001](https://attack.mitre.org/techniques/T1547/001/)) |


## Timeline (UTC)
:::timeline
2025-06-11 22:29:46 | PowerShell download command | `powershell.exe` executes `Invoke-WebRequest` to download `dghelper.dll` from `10.0.2.6`.
2025-06-11 22:29:50 | File creation | Sysmon Event ID 11 records `dghelper.dll` created under `C:\Windows\SysWOW64`.
2025-06-11 22:30:38 | Registry modification | `reg.exe` creates the `Updater` Run key, configured to execute `dghelper.dll` through `rundll32.exe`.
2025-06-11 22:31:19 | Certutil download command | `certutil.exe` executes `-urlcache -split -f` to download `mimi.exe` from `10.0.2.6`.
2025-06-11 22:31:19 | File creation | Sysmon Event ID 11 records `mimi.exe` created under `C:\Windows\SysWOW64`.
2025-06-11 22:31:33 | Process execution | Sysmon Event ID 1 records `mimi.exe` execution under `NT AUTHORITY\SYSTEM` (PID 9296).
:::


## Response actions
- Isolate the affected endpoint and follow the organization's incident response procedures.
- Identify the role of the internal IP address `10.0.2.6`.
- Review network traffic for suspicious communication.
- Preserve `dghelper.dll` and `mimi.exe` for forensic analysis.
- Calculate file hashes and check them against threat intelligence sources.
- Check other endpoints for similar activity.

## Findings
| Type | Indicator | Description |
|---|---|---|
| Affected Host | `WKS-4F1D.avongate.local` | Windows endpoint |
| Source IP | `10.0.2.6` | Internal IP address; identity and role unconfirmed |
| Network Port | `80/TCP` | HTTP connection to `10.0.2.6` |
| Download Utility | `powershell.exe` | Used `Invoke-WebRequest` to retrieve `dghelper.dll` |
| Download Utility | `certutil.exe` | Used `-urlcache -split -f` to retrieve `mimi.exe` |
| Downloaded File | `dghelper.dll` | Created under `C:\Windows\SysWOW64` |
| Downloaded File | `mimi.exe` | Created under `C:\Windows\SysWOW64` |
| PowerShell PID | `2748` | Associated with `dghelper.dll` creation |
| Certutil PID | `3244` | Associated with `mimi.exe` creation |
| Sysmon Evidence | Event IDs `1` and `11` | Process creation and file creation |

## Conclusion
- The investigation identified suspicious ingress tool transfer activity on `WKS-4F1D.avongate.local`.
- Two download commands using `powershell.exe` and `certutil.exe` were identified, both referencing the internal IP address `10.0.2.6`.
- Sysmon Event ID 11 confirmed the creation of `dghelper.dll` and `mimi.exe` under `C:\Windows\SysWOW64\`.
- The correlation between process creation (Event ID 1) and file creation (Event ID 11) supports the identification of Ingress Tool Transfer activity (T1105).
- The identity and role of `10.0.2.6`, as well as whether the downloaded files were subsequently executed, could not be confirmed from the available evidence.

---
title: Hunting PsExec Lateral Movement Artifacts
slug: hunting-psexec-lateral-movement-artifacts
date: 2026-12-04
category: Threat Hunting
summary: A threat-hunting investigation using Splunk to identify suspicious PsExec-based lateral movement activity across Windows endpoints.
topics: [Lateral Movement, PsExec]
tools: [Splunk, SPL, Sysmon, MITRE ATT&CK, PsExec]
attack: [T1021, T1543, T1559, S0029]      
labSource:  SOC 201 Course Labs – TCM Security  
labSourceUrl: https://tcm-sec.com/academy/security-operations-soc-201/
source: Lab Scenario: SOC 201 Course From TCM Security.
---

## Scenario
Following the suspicious activities identified during the [**previous investigation**](/investigations/hunting-suspicious-command-execution-artifacts/), 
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
- **Sysmon:** Event ID `1` (Process Creation), `3` (Network Connection), `11` (File Creation), `13` (Registry Value Set), `17` (Named Pipe Created), `18` (Named Pipe Connection).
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

Building on the [**previous investigation**](/investigations/hunting-suspicious-command-execution-artifacts/), this investigation shifts focus to potential lateral movement using PsExec.<br>**PsExec** is commonly used for remote command execution on Windows systems.

**Two implementations are relevant to this hunt:**
- [**Sysinternals PsExec:**](https://learn.microsoft.com/en-us/sysinternals/downloads/psexec) Typically uses the fixed service name `PSEXESVC` and executable name `PSEXESVC.exe`.
- [**Impacket PsExec:**](https://github.com/fortra/impacket/blob/master/examples/psexec.py) Uses the `RemComSvc` service binary, typically uploaded under a randomly generated filename, and creates a randomly named service by default.

The investigation is divided into three stages: hunting for service creation, identifying named pipe activity, and investigating remote process execution to uncover potential PsExec-based lateral movement.

---

### Stage 1: Hunting For Service Creation
I started the investigation by querying **Windows System Event ID 7045**, which records newly installed services. Service creation is one of the key behaviors associated with PsExec-based lateral movement, making it a useful starting point for identifying suspicious activity.

```SPL
index=aa15cbf9 
    EventCode=7045
    | table _time host ServiceName ImagePath ServiceType StartType AccountName
    | sort _time
```
![Suspicious Service Installation](<assets/investigations/Hunting Lateral Movement Artifacts/1.png>)

The query identified a newly installed service named `PtQC` on `WKS-4F1D`. Its executable was `THybZSNv.exe`, located in the Windows directory, and it was configured to run under the `LocalSystem` account, which has high privileges on Windows.

When a new service is created, its configuration is registered under the Services Registry key.
To investigate further, I queried Sysmon `Event ID 13` to examine changes to service ImagePath registry values and identify the executable associated with the service.

```SPL
index="aa15cbf9" 
    source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" 
    EventID=13 
    TargetObject="HKLM\\System\\CurrentControlSet\\Services\\*\\ImagePath"
    | table _time, Computer, User, TargetObject, Details, Image, ProcessId
    | stats values(TargetObject) as TargetObject, values(Details) as Details by Computer, Image, ProcessId
```
![Service ImagePath Registry Modification](<assets/investigations/Hunting Lateral Movement Artifacts/2.png>)
The results showed that the `PtQC` service's ImagePath points to `THybZSNv.exe`, matching the executable identified in Event ID 7045.

At this point, The random service name and executable filename raise suspicion of possible PsExec activity, particularly [**Impacket PsExec:**](https://github.com/fortra/impacket/blob/master/examples/psexec.py)
, which uses randomly generated names by default.
To investigate this further, I moved on to Hunting for named pipe activity to look for additional indicators associated with PsExec.

---

### Stage 2: Hunting for Named Pipe Activity
One of the common suspicious activities an attacker may use is **named pipes** ([Microsoft Documentation](https://learn.microsoft.com/en-us/windows/win32/ipc/named-pipes)).

Simply, named pipes allow PsExec to send commands to the remote system and receive the results.

To investigate this activity, we can query Sysmon Event IDs `17` (**Named Pipe Created**) and `18` (**Named Pipe Connected**), and search for events related to named pipes.

```SPL
index="aa15cbf9" 
    source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" 
    (EventID=17 OR EventID=18)
    EventType="*Pipe*"
    | table _time Computer User ,EventID, EventType, PipeName, Image, ProcessId
    | sort - _time

```
![Named Pipe Activity](<assets/investigations/Hunting Lateral Movement Artifacts/3.png>)

The results revealed four named pipes created by `THybZSNv.exe` (PID `10228`):
- `RemCom_communicaton`    -> Main communication
- `RemCom_stdinlsVQ33337`  -> Receives commands
- `RemCom_stdoutlsVQ33337` -> Returns command output
- `RemCom_stderrlsVQ33337` -> Returns error messages

Subsequently, Event ID `18` recorded connections to these pipes under the Windows System process (PID `4`).

These pipe names and their creation and connection activity are consistent with the RemCom communication mechanism used by Impacket PsExec, providing strong supporting evidence of PsExec-related activity on `WKS-4F1D`.

Now that we have identified the `PtQC` service and its associated executable, `THybZSNv.exe`, the next step is to investigate its execution and calculate its file hash. We can then search threat intelligence platforms to determine whether the executable is associated with any known malicious activity.

---

### Stage 3: Tracing Service Execution and File Reputation
The objective of this stage is to trace the execution of THybZSNv.exe, identify any child processes, and collect its SHA256 hash for further investigation using threat intelligence platforms.

```SPL
index=aa15cbf9 source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" EventCode=1
| search Image="*\\THybZSNv.exe" OR ParentImage="*\\THybZSNv.exe"
    | table _time host User Image ParentImage ProcessId ParentProcessId CommandLine SHA256
    | sort _time
```
`3c2fe308c0a563e06263bbacf793bbe9b2259d795fcc36b953793a7e499e7f71`

![ Remote Process Execution](<assets/investigations/Hunting Lateral Movement Artifacts/4.png>)
![Talos File Reputation](<assets/investigations/Hunting Lateral Movement Artifacts/5.png>)

![VirusTotal File Reputation](<assets/investigations/Hunting Lateral Movement Artifacts/6.png>)
![Code Insights From VirusTotal](<assets/investigations/Hunting Lateral Movement Artifacts/7.png>)
  

---

### Stage 4: Hunting for Remote Command Execution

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

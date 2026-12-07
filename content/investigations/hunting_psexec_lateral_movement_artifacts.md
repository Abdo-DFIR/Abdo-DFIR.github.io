---
title: Hunting PsExec Lateral Movement Artifacts
slug: hunting-psexec-lateral-movement-artifacts
date: 2026-12-04
category: Threat Hunting
summary: A threat-hunting investigation using Splunk to identify suspicious PsExec-based lateral movement activity across Windows endpoints.
topics: [Lateral Movement, PsExec]
tools: [Splunk, SPL, Sysmon, MITRE ATT&CK, PsExec]
attack: [T1543.003, T1559, S0029]      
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
- Suspicious Windows service (`PtQC`) created to execute `THybZSNv.exe`.
- RemCom named pipe activity consistent with `Impacket PsExec`.
- `whoami /all` and `ipconfig /all` executed for system discovery.
- Additional files (`dghelper.dll` and `mimi.exe`) downloaded and `mimi.exe` executed.
- Registry Run key modified to establish persistence.
- Security, System, and Application event logs cleared using `wevtutil`.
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
- [**Metasploit PsExec Module:**](https://github.com/rapid7/metasploit-framework/blob/master/modules/exploits/windows/smb/psexec.rb) Uses randomly generated service and executable names and can remove them after execution.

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

After identifying this activity, I moved on to examine the execution of the service executable, `THybZSNv.exe`.

I queried Sysmon Event ID 1 (Process Creation) to examine the `Process ID (PID)`, `Parent Process ID (PPID)`, and image paths. This helps trace the execution of the service executable and identify any child processes.

```SPL
index=aa15cbf9 
    source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational" 
    EventID=1 
    | search Image="*\\THybZSNv.exe" OR ParentImage="*\\THybZSNv.exe"
    | table _time host User Image ParentImage ProcessId ParentProcessId CommandLine SHA256
    | sort _time
```
![ Remote Process Execution](<assets/investigations/Hunting Lateral Movement Artifacts/4.png>)

The results showed that `services.exe` launched `THybZSNv.exe`, which subsequently spawned `cmd.exe`. This indicates that the service executable initiated command-line activity. 
To understand what the attacker was attempting to execute, I will further investigate the child processes spawned by `cmd.exe` in the next stage.

Additionally, Sysmon Event ID 1 provided the SHA256 hash of `THybZSNv.exe`:

`3c2fe308c0a563e06263bbacf793bbe9b2259d795fcc36b953793a7e499e7f71`

I used this hash to check the file's reputation using [Cisco Talos Intelligence](https://talosintelligence.com/) and [VirusTotal](https://www.virustotal.com/gui/file/3c2fe308c0a563e06263bbacf793bbe9b2259d795fcc36b953793a7e499e7f71).

![Talos File Reputation](<assets/investigations/Hunting Lateral Movement Artifacts/5.png>)

![VirusTotal File Reputation](<assets/investigations/Hunting Lateral Movement Artifacts/6.png>)

![Code Insights From VirusTotal](<assets/investigations/Hunting Lateral Movement Artifacts/7.png>)
  
The findings strongly support the use of PsExec for remote execution. The next step is to investigate the child processes spawned by `cmd.exe` to identify the commands executed by the attacker and understand their activities on the compromised system.

---

### Stage 4: Hunting for Remote Command Execution

After identifying that the attacker invoked `cmd.exe` (PID `3916`), we need to examine all child processes spawned by this process to identify the commands executed by the attacker.

```SPL
index=aa15cbf9 source="XmlWinEventLog:Microsoft-Windows-Sysmon/Operational"   
    EventID=1 
    ParentProcessId=3916
    | table _time host User ParentImage Image CommandLine 
    | sort _time
```
![Remote Command Execution](<assets/investigations/Hunting Lateral Movement Artifacts/8.png>)

We observed several suspicious activities, including registry-based persistence, event log clearing, and suspicious C2-related communication. These findings are explored in the following investigations:
- [Hunting Suspicious C2 Activity & Ingress Tool Transfer](investigations/hunting-suspicious-c2-activity-ingress-tool-transfer/)
- [Hunting Registry Run Key Persistence](investigations/hunting-registry-run-key-persistence/)
- [Hunting Defense Evasion Artifacts](investigations/hunting-defense-evasion-artifacts/)


## MITRE ATT&CK Mapping
| Observed Activity | Tactic | Technique |
|---|---|---|
| PsExec-related service creation and execution | Persistence, Privilege Escalation | [T1543.003 – Windows Service](https://attack.mitre.org/techniques/T1543/003/) |
| RemCom named pipes used for communication between the service and client | Execution | [T1559 – Inter-Process Communication](https://attack.mitre.org/techniques/T1559/) |
| `whoami /all` | Discovery | [T1033 – System Owner/User Discovery](https://attack.mitre.org/techniques/T1033/) |
| `ipconfig /all` | Discovery | [T1016 – System Network Configuration Discovery](https://attack.mitre.org/techniques/T1016/) |
| PowerShell download of `dghelper.dll` | Command and Control | [T1105 – Ingress Tool Transfer](https://attack.mitre.org/techniques/T1105/) |
| Registry Run key modification | Persistence | [T1547.001 – Registry Run Keys / Startup Folder](https://attack.mitre.org/techniques/T1547/001/) |
| Clearing Windows event logs using `wevtutil` | Defense Evasion | [T1070.001 – Clear Windows Event Logs](https://attack.mitre.org/techniques/T1070/001/) |
| Downloading `mimi.exe` using Certutil | Command and Control | [T1105 – Ingress Tool Transfer](https://attack.mitre.org/techniques/T1105/) |


## Timeline (UTC)
:::timeline
2025-06-11 22:28:11 | Service execution | `THybZSNv.exe` is launched by `services.exe`.
2025-06-11 22:28:12 | Named pipe creation | `THybZSNv.exe` creates the RemCom communication pipe.
2025-06-11 22:28:14 | Named pipe activity | RemCom stdin, stdout, and stderr pipes are created and connected.
2025-06-11 22:28:37 | User enumeration | `whoami.exe` executes `whoami /all` to enumerate the current security context and privileges.
2025-06-11 22:28:44 | Network discovery | `ipconfig.exe` executes `ipconfig /all` to collect network configuration information.
2025-06-11 22:29:46 | DLL download | `powershell.exe` executes `Invoke-WebRequest` to download `dghelper.dll` from `10.0.2.6`.
2025-06-11 22:30:38 | Registry persistence | `reg.exe` adds the `Updater` value under the Registry Run key.
2025-06-11 22:30:48 | Defense evasion | `wevtutil.exe` clears the Security event log.
2025-06-11 22:30:54 | Defense evasion | `wevtutil.exe` clears the System event log.
2025-06-11 22:30:58 | Defense evasion | `wevtutil.exe` clears the Application event log.
2025-06-11 22:31:19 | Tool download | `certutil.exe` downloads `mimi.exe` from `10.0.2.6`.
2025-06-11 22:31:33 | Process execution | `mimi.exe` is executed.
:::


## Findings
| Type | Indicator | Description |
|---|---|---|
| Host | `WKS-4F1D` | Affected workstation |
| User | `NT AUTHORITY\SYSTEM` | Activity performed under the SYSTEM account |
| Service | `PtQC` | Suspicious service created on the host |
| Executable | `THybZSNv.exe` | Service executable associated with PsExec-related activity |
| SHA256 | `3c2fe308c0a563e06263bbacf793bbe9b2259d795fcc36b953793a7e499e7f71` | Hash of `THybZSNv.exe` |
| Named Pipes | `RemCom_*` | RemCom communication, stdin, stdout, and stderr pipes |
| Internal IP | `10.0.2.6` | Source of the downloaded files |
| Downloaded DLL | `dghelper.dll` | Downloaded using PowerShell |
| Registry Key | `HKLM\Software\Microsoft\Windows\CurrentVersion\Run` | `Updater` value configured to execute the DLL through `rundll32` |
| Downloaded Executable | `mimi.exe` | Downloaded using Certutil and subsequently executed |
| Event Log Clearing | Security, System, Application | Logs cleared using `wevtutil` |

## Response actions
- Isolate the infected host to prevent further malicious activity.
- Acquire a memory dump for forensic analysis.
- Preserve forensic evidence including event logs, registry hives, and suspicious files.
- Perform endpoint investigation to identify additional malicious activity.
- Stop the `PtQC` service.
- Remove malicious files and registry entries.
- Reset compromised credentials.
- Check other systems for similar activity and potential compromise.

## Detection Improvement
- Monitor unusual Windows service creation, especially services with random names or executable paths.
- Create alerts for suspicious RemCom named pipe activity.
- Monitor Registry Run key modifications for unexpected entries.
- Alert when Windows event logs are cleared using `wevtutil`.
- Correlate service creation, process execution, and named pipe events to identify PsExec-related activity.

## Conclusion
- This investigation identified suspicious `PsExec` activity on `WKS-4F1D`, including service creation, RemCom named pipes, and remote command execution.
- The attacker performed system and network discovery, downloaded additional files, created a Registry Run key for persistence, and cleared Windows event logs.
- These findings highlight the importance of monitoring service creation, process execution, named pipes, and registry activity to detect suspicious lateral movement.
---
title: Sysmon Event ID Cheat Sheet 
date: 2026-12-17
category: Windows Forensics
summary: A practical reference to Sysmon Event IDs, their descriptions, and their applications in detecting suspicious activity during Windows investigations.
topics: [Cheat Sheet]
tools: [Sysmon, Event Viewer, Process Explorer]
source: Research note
---
**Log Location:** `Event Viewer > Applications and Services Logs > Microsoft > Windows > Sysmon > Operational`

**EVTX File:** `C:\Windows\System32\winevt\Logs\Microsoft-Windows-Sysmon%4Operational.evtx`

**Sysmon Reference:** [Microsoft Sysmon Documentation](https://learn.microsoft.com/en-us/sysinternals/downloads/sysmon)

---

## Process & Execution Events

| Event ID | Description | Use Case |
|--------|-------------|----------|
| **1** | Process creation | Detect suspicious executions, LOLBins, malware launch |
| **5** | Process terminated | Identify short-lived or self-deleting malware |
| **8** | CreateRemoteThread | Detect process injection |
| **10** | Process accessed | Detect LSASS access and credential dumping |
| **25** | Process tampering | Detect process hollowing and image replacement |

---

## File & Image Events

| Event ID | Description | Use Case |
|--------|-------------|----------|
| **2** | File creation time changed | Detect timestomping (anti-forensics) |
| **7** | Image (DLL) loaded | Detect DLL hijacking or unsigned DLLs |
| **11** | File created | Detect dropped malware or payload staging |
| **15** | File stream created (ADS) | Detect hidden data using Alternate Data Streams |
| **23** | File deleted (archived) | Detect malware cleanup behavior |
| **26** | File deleted (logged) | Track destructive activity |
| **27** | Executable file blocked | Prevent malware execution |
| **28** | File shredding blocked | Detect anti-forensics attempts |
| **29** | Executable file created | Detect newly staged executables |

---

## Network & Lateral Movement

| Event ID | Description | Use Case |
|--------|-------------|----------|
| **3** | Network connection | Detect C2 communication |
| **17** | Named pipe created | Detect malware IPC channels |
| **18** | Named pipe connected | Detect lateral movement |
| **22** | DNS query | Detect malicious or suspicious domains |

---

## Registry & WMI Persistence

| Event ID | Description | Use Case |
|--------|-------------|----------|
| **12** | Registry key/value created or deleted | Detect persistence mechanisms |
| **13** | Registry value set | Detect autorun or service changes |
| **14** | Registry key/value renamed | Detect registry evasion |
| **19** | WMI event filter created | Detect fileless persistence |
| **20** | WMI consumer created | Detect malicious WMI execution |
| **21** | WMI filter–consumer binding | Confirm WMI persistence |

---

## System & Integrity Monitoring

| Event ID | Description | Use Case |
|--------|-------------|----------|
| **6** | Driver loaded | Detect unsigned or malicious drivers |
| **16** | Sysmon configuration changed | Detect tampering with monitoring |
| **9** | Raw disk access read | Detect credential theft or forensic evasion |
| **24** | Clipboard content changed | Detect data exfiltration via clipboard |
| **255** | Sysmon error | Monitor Sysmon health |




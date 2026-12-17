---
title: Windows Event Logs Cheat Sheet 
date: 2026-12-01
category: Windows Forensics
summary: A consolidated reference of Windows Event IDs, organized by **log location** so you know exactly where to look during an investigation. 
topics: [Cheat Sheet]
tools: [Event Viewer, Process Explorer]
source: Research note
---

## Security Log
*Event Viewer: `Windows Logs > Security`* <br>
*File: `C:\Windows\System32\winevt\Logs\Security.evtx`*

### Authentication & Logon Events

| Event ID | Description |
|---|---|
| **4624** | Successful logon (see Logon Type Codes below) |
| **4625** | Failed logon |
| **4634** | Logoff |
| **4647** | User-initiated logoff (replaces 4634 for Interactive/RemoteInteractive logons) |
| **4648** | Logon using explicit credentials (RunAs) |
| **4672** | Special privilege logon (Admin / SYSTEM) |
| **4776** | NTLM credential validation attempt (DC validates credentials) |
| **4768** | Kerberos TGT request (AS-REQ) |
| **4769** | Kerberos service ticket request (TGS-REQ) — also relevant to Pass-the-Ticket abuse |
| **4771** | Kerberos pre-authentication failed |
| **4740** | Account locked out |

### Account Management & Privilege Escalation

| Event ID | Description |
|---|---|
| **4720** | User account created |
| **4722** | User account enabled |
| **4723** | User attempted to change password |
| **4724** | Password reset (admin action) |
| **4725** | User account disabled |
| **4726** | User account deleted |
| **4738** | User account changed |
| **4756** | User added to privileged group |
| **4757** | User removed from privileged group |
| **4673** | Privileged service was called |
| **4674** | Operation performed on a privileged object |
| **4798** | A user's local group membership was enumerated |
| **4799** | A security-enabled local group membership was enumerated |

### Process Creation, Execution & Persistence

| Event ID | Description |
|---|---|
| **4688** | New process created (requires process creation auditing; some processes logged by default) |
| **4689** | Process exited |
| **4697** | Service installed (Security log equivalent of System log 7045) |
| **4698** | Scheduled task created (requires auditing) |
| **4699** | Scheduled task deleted |
| **4700** | Scheduled task enabled |
| **4701** | Scheduled task disabled |

### Network Access & Lateral Movement

| Event ID | Description |
|---|---|
| **5140** | Network share accessed |
| **5145** | Network share object access check (detailed file share access) |
| **5156** | Allowed network connection (Windows Filtering Platform) |
| **5157** | Blocked network connection (Windows Filtering Platform) |
| **4649** | Replay attack detected |

### Security Policy & Tampering

| Event ID | Description |
|---|---|
| **1102** | Security log cleared  |
| **4719** | Audit policy changed |
| **4732** | User added to security-enabled local group |
| **4733** | User removed from security-enabled local group |
| **4735** | Security-enabled local group modified |
| **4737** | Security-enabled global group modified |
| **4764** | Group type changed / group deleted |

---

##  System Log
*Event Viewer: `Windows Logs > System`*  <br>
*File: `C:\Windows\System32\winevt\Logs\System.evtx`*

| Event ID | Description |
|---|---|
| **7022** | Service hung on startup |
| **7030** | Service marked as interactive (potential persistence indicator) |
| **7034** | A service terminated unexpectedly (has done so *y* times) |
| **7035** | Service control sent (start / stop / restart) |
| **7036** | Service entered the running or stopped state |
| **7040** | Service startup type changed |
| **7045** | A new service was installed in the system (System log equivalent of Security log 4697) |
| **7009** | Timeout reached waiting for a service to connect |
| **104** | Log file was cleared (shows for System, Application, and other non-Security logs) ⚠️ |

---

##  Application Log
*Event Viewer: `Windows Logs > Application`*
*File: `C:\Windows\System32\winevt\Logs\Application.evtx`*

### General Application Events

| Event ID | Description |
|---|---|
| **1000** | Application Error* |
| **1002** | Application Hang* |

_Third-party software (antivirus) can also write to this log — don't assume every entry is native Windows._

###  Windows Defender / Antivirus (also written to Application log)

| Event ID | Description |
|---|---|
| **1116** | Malware or potentially unwanted software detected |
| **1117** | Antimalware platform took action on detected threat |
| **1118** | Malware removed |
| **5007** | Windows Defender configuration changed |

### ESENT Provider (Database Engine)

| Event ID | Description |
|---|---|
| **216** | Database location change detected |
| **325** | Database engine created a new database |
| **326** | Database engine attached a database |
| **327** | Database engine detached a database |

---

##  Operational & Specialized Logs
*Event Viewer: `Applications and Services Logs > Microsoft > Windows > [Component] > Operational`*  <br>
*Files: `C:\Windows\System32\winevt\Logs\` — operational logs use `%4` in place of `/` in the filename (`Microsoft-Windows-PowerShell%4Operational.evtx`)*

###  Windows PowerShell
*File: `C:\Windows\System32\winevt\Logs\Windows PowerShell.evtx`*

| Event ID | Description |
|---|---|
| **400** | Engine state changed from None to Available (PowerShell session started) |
| **600** | Provider "x" started |
| **4103** | PowerShell Module Logging — records cmdlets and parameters executed |
| **4104** | PowerShell Script Block Logging — records full script content executed |
| **4105** | PowerShell command started |
| **4106** | PowerShell command completed |

###  Microsoft-Windows-PowerShell/Operational
*File: `C:\Windows\System32\winevt\Logs\Microsoft-Windows-PowerShell%4Operational.evtx`*

| Event ID | Description |
|---|---|
| **4104** | Creating Scriptblock text — full script block logged*(enabled by default in PowerShell v5+ for scripts flagged as potentially malicious, logged as warnings)* |

###  Microsoft-Windows-TaskScheduler/Operational
*File: `C:\Windows\System32\winevt\Logs\Microsoft-Windows-TaskScheduler%4Operational.evtx`*

| Event ID | Description |
|---|---|
| **106** | User *x* registered a new Task Scheduler task *y* |
| **141** | User *x* deleted Task Scheduler task *y* |
| **100** | Task Scheduler started instance of task *y* for user *z* |
| **102** | Task Scheduler successfully finished instance of task *y* for user *z* |

###  Microsoft-Windows-Windows Defender/Operational
*File: `C:\Windows\System32\winevt\Logs\Microsoft-Windows-Windows Defender%4Operational.evtx`*

| Event ID | Description |
|---|---|
| **1116** | Antimalware platform detected malware or potentially unwanted software |
| **1117** | Antimalware platform took action to protect the system |

###  Microsoft-Windows-TerminalServicesLocalSessionManager/Operational
*File: `C:\Windows\System32\winevt\Logs\Microsoft-Windows-TerminalServices-LocalSessionManager%4Operational.evtx`*

| Event ID | Description |
|---|---|
| **21** | RDS: Session logon succeeded |
| **22** | RDS: Shell start notification received |
| **23** | RDS: Session logoff succeeded |
| **24** | RDS: Session has been disconnected |
| **25** | RDS: Session reconnection succeeded |

### Microsoft-Windows-TerminalServices-RemoteConnectionManager/Operational
*File: `C:\Windows\System32\winevt\Logs\Microsoft-Windows-TerminalServices-RemoteConnectionManager%4Operational.evtx`*

| Event ID | Description |
|---|---|
| **1149** | RDS: User authentication succeeded* *(occurs BEFORE actual authentication — only confirms a successful network connection, not a successful logon)* |

### Microsoft-Windows-TerminalServices-RDPClient/Operational
*File: `C:\Windows\System32\winevt\Logs\Microsoft-Windows-TerminalServices-RDPClient%4Operational.evtx`*

| Event ID | Description |
|---|---|
| **1029** | `Base64(SHA256(UserName))` hash logged *(created on the SOURCE/initiating machine; contains a hash of the username used to connect out)* |

---

## Logon Type Codes 

| Type | Description |
|---|---|
| **2** | Console (interactive, local) |
| **3** | Network |
| **4** | Batch (Scheduled Tasks) |
| **5** | Windows Service |
| **7** | Screen Lock/Unlock |
| **8** | Network (Cleartext Logon) |
| **9** | Alternate Credentials Specified (RunAs) |
| **10** | Remote Interactive (RDP) |
| **11** | Cached Credentials (logon with cached creds, offline DC) |
| **12** | Cached Remote Interactive (RDP, similar to Type 10) |
| **13** | Cached Unlock (similar to Type 7) |


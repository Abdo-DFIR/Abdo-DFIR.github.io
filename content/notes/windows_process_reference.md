---
title: Core Windows Process Reference
date: 2026-12-16
category: Windows Forensics
summary: Baseline of important Windows processes with path, parent, instances, account, start time, role and hunting red flags.
topics: [Cheat Sheet]
tools: [Event Viewer, Process Explorer]
source: Research note
---

# Core Windows Processes Cheat Sheet

## Process Tree

```text
System
├── Registry
└── smss.exe
    ├── csrss.exe          (parent smss instance exits)
    ├── wininit.exe        (parent smss instance exits)
    │   ├── services.exe
    │   │   ├── svchost.exe
    │   │   │   ├── RuntimeBroker.exe, taskhostw.exe
    │   │   │   └── WmiPrvSE.exe, dllhost.exe
    │   │   ├── spoolsv.exe
    │   │   └── MsMpEng.exe
    │   ├── lsass.exe
    │   ├── LsaIso.exe     (Credential Guard only)
    │   └── fontdrvhost.exe
    └── winlogon.exe       (parent smss instance exits)
        ├── LogonUI.exe
        ├── dwm.exe
        ├── fontdrvhost.exe
        └── userinit.exe   (exits)
            └── explorer.exe
```

---

## Core System Processes

### System (Windows Kernel System Process)

- **Image Path:** N/A (kernel threads, not started from a user-mode executable)
- **Parent Process:** None
- **Number of Instances:** One
- **User Account:** Local System
- **Start Time:** Boot
- **Description:** Hosts kernel-mode threads for the OS and drivers. Always PID 4.
- **Red Flags:** PID other than 4, any parent process, more than one instance.

### Registry (Registry Process)

- **Image Path:** N/A (minimal process)
- **Parent Process:** System
- **Number of Instances:** One
- **User Account:** Local System
- **Start Time:** Boot
- **Description:** Holds registry hive data in memory (Windows 10 1803 and later).
- **Red Flags:** Parent other than System, an executable on disk named `Registry.exe`.

### smss.exe (Session Manager Subsystem)

- **Image Path:** `%SystemRoot%\System32\smss.exe`
- **Parent Process:** System
- **Number of Instances:** One master instance, plus a temporary child for each new session that exits
- **User Account:** Local System
- **Start Time:** Within seconds of boot
- **Description:** Session Manager. Creates sessions. Starts `csrss.exe` and `wininit.exe` in Session 0, and `csrss.exe` and `winlogon.exe` in user sessions.
- **Red Flags:** Parent other than System, wrong path, extra instances that do not exit.

### csrss.exe (Client/Server Runtime Subsystem)

- **Image Path:** `%SystemRoot%\System32\csrss.exe`
- **Parent Process:** Created by an instance of `smss.exe` that exits (appears orphaned)
- **Number of Instances:** Two or more
- **User Account:** Local System
- **Start Time:** Within seconds of boot for Sessions 0 and 1; more as sessions are created
- **Description:** Client/Server Runtime. Handles process and thread creation support and parts of the Windows subsystem.
- **Red Flags:** Misspellings (`cssrs.exe`, `csrsss.exe`), wrong path, a visible running parent.

### wininit.exe (Windows Initialization Process)

- **Image Path:** `%SystemRoot%\System32\wininit.exe`
- **Parent Process:** Created by an instance of `smss.exe` that exits
- **Number of Instances:** One
- **User Account:** Local System
- **Start Time:** Within seconds of boot
- **Description:** Initializes Session 0. Starts `services.exe`, `lsass.exe`, `fontdrvhost.exe` and, with Credential Guard, `LsaIso.exe`.
- **Red Flags:** More than one instance, running outside Session 0.

### services.exe (Service Control Manager)

- **Image Path:** `%SystemRoot%\System32\services.exe`
- **Parent Process:** `wininit.exe`
- **Number of Instances:** One
- **User Account:** Local System
- **Start Time:** Within seconds of boot
- **Description:** Service Control Manager. Loads and manages services and auto-start drivers.
- **Red Flags:** More than one instance, wrong parent. Check new service installs (Event IDs 7045 and 4697).

### svchost.exe (Service Host)

- **Image Path:** `%SystemRoot%\System32\svchost.exe` (32-bit copy in `SysWOW64`)
- **Parent Process:** `services.exe`
- **Number of Instances:** Many
- **User Account:** Local System, Network Service, Local Service, or the logged-on user for per-user services
- **Start Time:** Mostly near boot; others start on demand
- **Description:** Generic host for DLL-based services. Normally runs with `-k <group>`.
- **Red Flags:** Missing `-k`, parent other than `services.exe`, wrong path, misspellings (`scvhost.exe`), unusual `ServiceDll`.

### lsass.exe (Local Security Authority Subsystem Service)

- **Image Path:** `%SystemRoot%\System32\lsass.exe`
- **Parent Process:** `wininit.exe`
- **Number of Instances:** One
- **User Account:** Local System
- **Start Time:** Within seconds of boot
- **Description:** Local Security Authority. Validates credentials, enforces security policy and creates access tokens. A main target for credential theft.
- **Red Flags:** More than one instance, unexpected child processes, other processes reading its memory (Sysmon Event ID 10), dump files.

### LsaIso.exe (LSA Isolated)

- **Image Path:** `%SystemRoot%\System32\LsaIso.exe`
- **Parent Process:** `wininit.exe`
- **Number of Instances:** Zero or one
- **User Account:** Local System
- **Start Time:** Within seconds of boot
- **Description:** Isolated LSA. Protects credential secrets using virtualization-based security (Credential Guard).
- **Red Flags:** Wrong parent or path, more than one instance.

---

## Logon, Session and Interface

### winlogon.exe (Windows Logon Application)

- **Image Path:** `%SystemRoot%\System32\winlogon.exe`
- **Parent Process:** Created by an instance of `smss.exe` that exits (appears orphaned)
- **Number of Instances:** One or more
- **User Account:** Local System
- **Start Time:** Within seconds of boot for Session 1; more for new sessions (RDP, Fast User Switching)
- **Description:** Handles interactive logons and logoffs. Launches `LogonUI.exe`, which collects credentials for validation by `lsass.exe`. After authentication, the user's `NTUSER.DAT` is loaded into HKCU and `userinit.exe` starts the shell.
- **Red Flags:** Modified `Shell` or `Userinit` values under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`.

### LogonUI.exe (Windows Logon User Interface Host)

- **Image Path:** `%SystemRoot%\System32\LogonUI.exe`
- **Parent Process:** `winlogon.exe`
- **Number of Instances:** Zero or more
- **User Account:** Local System
- **Start Time:** When a logon or lock screen is shown
- **Description:** Displays the logon screen and uses credential providers to collect credentials.
- **Red Flags:** Unknown credential provider DLLs, unexpected child processes such as `cmd.exe`.

### userinit.exe (Userinit Logon Application)

- **Image Path:** `%SystemRoot%\System32\userinit.exe`
- **Parent Process:** `winlogon.exe`
- **Number of Instances:** One per logon, short-lived
- **User Account:** Logged-on user
- **Start Time:** At user logon
- **Description:** Runs logon scripts, starts the shell, then exits.
- **Red Flags:** Stays running, starts something other than the expected shell.

### explorer.exe (Windows Explorer)

- **Image Path:** `%SystemRoot%\explorer.exe`
- **Parent Process:** Created by `userinit.exe`, which exits
- **Number of Instances:** One or more per interactive user
- **User Account:** Logged-on user
- **Start Time:** At user logon
- **Description:** Windows shell: desktop, taskbar, Start and File Explorer. Parent of most user-launched programs.
- **Red Flags:** Running from `System32`, running as SYSTEM, unexpected outbound network connections.

### dwm.exe (Desktop Window Manager)

- **Image Path:** `%SystemRoot%\System32\dwm.exe`
- **Parent Process:** `winlogon.exe`
- **Number of Instances:** One per session with a display
- **User Account:** `Window Manager\DWM-<n>`
- **Start Time:** When the session is created
- **Description:** Desktop Window Manager. Composes the desktop.
- **Red Flags:** Wrong parent, path or account.

### fontdrvhost.exe (Usermode Font Driver Host)

- **Image Path:** `%SystemRoot%\System32\fontdrvhost.exe`
- **Parent Process:** `wininit.exe` (Session 0) or `winlogon.exe` (user sessions)
- **Number of Instances:** One or more
- **User Account:** `Font Driver Host\UMFD-<n>`
- **Start Time:** When the session is created
- **Description:** User-mode font driver host.
- **Red Flags:** Wrong parent, path or account.

### RuntimeBroker.exe (Runtime Broker)

- **Image Path:** `%SystemRoot%\System32\RuntimeBroker.exe`
- **Parent Process:** `svchost.exe`
- **Number of Instances:** One or more
- **User Account:** Logged-on user
- **Start Time:** On demand
- **Description:** Brokers permissions for Store (UWP) apps.
- **Red Flags:** Wrong parent or path.

### taskhostw.exe (Host Process for Windows Tasks)

- **Image Path:** `%SystemRoot%\System32\taskhostw.exe`
- **Parent Process:** `svchost.exe` (Task Scheduler service)
- **Number of Instances:** One or more
- **User Account:** Varies with the task
- **Start Time:** On demand
- **Description:** Hosts DLL-based scheduled tasks.
- **Red Flags:** Suspicious task definitions (Event ID 4698, TaskScheduler log ID 106).

---

## Services, Security and Hosts

### spoolsv.exe (Print Spooler Subsystem App)

- **Image Path:** `%SystemRoot%\System32\spoolsv.exe`
- **Parent Process:** `services.exe`
- **Number of Instances:** Zero or one
- **User Account:** Local System
- **Start Time:** Usually at boot
- **Description:** Print Spooler. Abused for privilege escalation (PrintNightmare).
- **Red Flags:** Child shells, new or unsigned printer driver DLLs.

### MsMpEng.exe (Microsoft Malware Protection Engine)

- **Image Path:** `%ProgramData%\Microsoft\Windows Defender\Platform\<version>\MsMpEng.exe`
- **Parent Process:** `services.exe`
- **Number of Instances:** One when Defender is active
- **User Account:** Local System
- **Start Time:** At boot
- **Description:** Microsoft Defender Antivirus engine.
- **Red Flags:** Unexpectedly stopped, new exclusions (Defender Event ID 5007), protection disabled (5001).

### WmiPrvSE.exe (WMI Provider Host)

- **Image Path:** `%SystemRoot%\System32\wbem\WmiPrvSE.exe`
- **Parent Process:** `svchost.exe`
- **Number of Instances:** Zero or more
- **User Account:** Local System, Network Service or Local Service
- **Start Time:** On demand
- **Description:** WMI Provider Host. Used for management, remote execution and persistence.
- **Red Flags:** Spawning `cmd.exe` or `powershell.exe`, a common sign of WMI execution.

### dllhost.exe (COM Surrogate)

- **Image Path:** `%SystemRoot%\System32\dllhost.exe` (32-bit copy in `SysWOW64`)
- **Parent Process:** `svchost.exe`
- **Number of Instances:** Zero or more
- **User Account:** Varies
- **Start Time:** On demand
- **Description:** COM Surrogate. Runs COM objects outside the calling process, normally with `/Processid:{GUID}`.
- **Red Flags:** No `/Processid` argument, unexpected network connections.

### rdpclip.exe (RDP Clipboard Monitor)

- **Image Path:** `%SystemRoot%\System32\rdpclip.exe`
- **Parent Process:** `svchost.exe` (Remote Desktop Services)
- **Number of Instances:** One per RDP session
- **User Account:** Logged-on RDP user
- **Start Time:** At RDP logon
- **Description:** Shares the clipboard between RDP client and host. Useful evidence of RDP activity.
- **Red Flags:** Present when RDP use is not expected. Correlate with Event ID 4624, Logon Type 10.

---

## Commonly Abused Binaries (LOLBins)

These are legitimate, so judge them by parent, command line and network activity.

### powershell.exe (Windows PowerShell)

- **Image Path:** `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`
- **Parent Process:** Usually `explorer.exe`, `cmd.exe` or a management tool
- **Number of Instances:** Zero or more
- **User Account:** Logged-on user, or the account of the launching process
- **Start Time:** On demand
- **Description:** Scripting and administration shell.
- **Red Flags:** `-enc`, hidden window, download cradles, spawned by Office. Check Event ID 4104 (Script Block Logging).

### cmd.exe (Windows Command Processor)

- **Image Path:** `%SystemRoot%\System32\cmd.exe`
- **Parent Process:** Usually `explorer.exe` or a script or management tool
- **Number of Instances:** Zero or more
- **User Account:** Logged-on user, or the account of the launching process
- **Start Time:** On demand
- **Description:** Windows command shell.
- **Red Flags:** Spawned by Office, browsers, web servers or `WmiPrvSE.exe`; obfuscated commands.

### rundll32.exe (Windows Host Process (Rundll32))

- **Image Path:** `%SystemRoot%\System32\rundll32.exe`
- **Parent Process:** Varies
- **Number of Instances:** Zero or more
- **User Account:** Logged-on user, or the account of the launching process
- **Start Time:** On demand
- **Description:** Runs functions exported by DLLs.
- **Red Flags:** No arguments, DLL in a user-writable folder, `comsvcs.dll` with `MiniDump` (LSASS dumping).

### mshta.exe (Microsoft HTML Application Host)

- **Image Path:** `%SystemRoot%\System32\mshta.exe`
- **Parent Process:** Usually `explorer.exe`
- **Number of Instances:** Zero or more
- **User Account:** Logged-on user, or the account of the launching process
- **Start Time:** On demand
- **Description:** Runs HTML Application (HTA) files.
- **Red Flags:** URLs or inline script, spawning shells.

### regsvr32.exe (Microsoft Register Server)

- **Image Path:** `%SystemRoot%\System32\regsvr32.exe`
- **Parent Process:** Varies, often an installer
- **Number of Instances:** Zero or more
- **User Account:** Logged-on user, or the account of the launching process
- **Start Time:** On demand
- **Description:** Registers and unregisters COM DLLs.
- **Red Flags:** `/i:http` with `scrobj.dll`, DLL in a user-writable folder.

### Also Watch

| Process | Red Flags |
|---|---|
| `wscript.exe` (Windows Script Host) / `cscript.exe` (Console Based Script Host) | Scripts from Temp, Downloads or AppData |
| `schtasks.exe` (Task Scheduler Configuration Tool) | `/create` pointing to user-writable paths |
| `certutil.exe` (Certification Utility) | `-urlcache` downloads, `-decode` |
| `conhost.exe` (Console Window Host) | Unexpected parent, `--headless` |

---

## Quick Triage Checklist

1. **Path:** Is it running from the expected folder?
2. **Name:** Is it misspelled or using look-alike characters?
3. **Parent:** Does the parent match the baseline?
4. **Instances:** Are there too many?
5. **Account:** Is it running as the expected user?
6. **Start time:** Did a boot process start much later?
7. **Signature and command line:** Is it signed, and do the arguments make sense?

_**Process creation logs:** Security Event ID 4688 (needs auditing enabled) and Sysmon Event ID 1._

## Lookup Resources
 
| Resource | Description |
|---|---|
| [**EchoTrail Insights**](https://www.echotrail.io) | Investigate process names and hashes, including common execution paths, parent processes, and child processes. |
| [**LOLBAS**](https://lolbas-project.github.io) | Identify how legitimate Windows binaries can be abused for malicious purposes. |
| [**xCyclopedia**](https://strontic.github.io/xcyclopedia/) | Look up Windows executables, file hashes, and command-line reference information. |
| [**Winbindex**](https://github.com/m417z/winbindex) | Find Windows binary versions and their corresponding hashes. |
| [**LOLDrivers**](https://github.com/magicsword-io/LOLDrivers) | Identify known vulnerable and malicious Windows drivers. |
| [**SANS Hunt Evil Poster**](https://share.ialab.dsu.edu/CAE_Workshops/2019/Incident%20Response/Supplementary%20Material/SANS_Poster_2018_Hunt_Evil_FINAL.pdf) | Reference normal Windows process behavior and identify potentially suspicious activity. |
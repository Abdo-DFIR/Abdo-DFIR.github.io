---
title: Windows Boot-to-User Process Tree
date: 2026-12-05
category: Windows Forensics
summary: Reference of the Windows process hierarchy from system initialization to interactive user logon, including key system and user-session processes.
topics: [Cheat Sheet]
tools: [Event Viewer, Process Explorer]
source: Research note
---

## Core Windows Process Tree

![Windows Boot-to-User Process Tree](/assets/notes/windows_process_tree.svg)

---

## Detailed Windows Process Hierarchy

```
System (PID 4)
├── Registry
├── Memory Compression
└── smss.exe (Session Manager Subsystem - master)
    │
    ├──> Session 0 (System Session) - child smss.exe, exits
    │    ├── csrss.exe (Client/Server Runtime Subsystem)
    │    └── wininit.exe (Windows Initialization Process)
    │        ├── services.exe (Service Control Manager)
    │        │   ├── svchost.exe (Host Process for Windows Services - many instances)
    │        │   │   ├── WmiPrvSE.exe (WMI)
    │        │   │   ├── audiodg.exe (Audio engine)
    │        │   │   ├── RuntimeBroker.exe (UWP app permissions)
    │        │   │   ├── taskhostw.exe (Host for scheduled/COM tasks)
    │        │   │   ├── sihost.exe (Shell Infrastructure Host)
    │        │   │   ├── ShellExperienceHost.exe (Modern UI / Start Menu)
    │        │   │   ├── SearchHost.exe (SearchApp.exe on older Windows 10)
    │        │   │   ├── TextInputHost.exe (Language / IME / input)
    │        │   │   ├── smartscreen.exe (Windows SmartScreen)
    │        │   │   └── dllhost.exe (COM surrogate)
    │        │   ├── spoolsv.exe (Print Spooler)
    │        │   ├── MsMpEng.exe (Windows Defender / Security)
    │        │   └── SearchIndexer.exe (Windows Search indexer)
    │        ├── lsass.exe (Local Security Authority Subsystem Service)
    │        ├── lsaiso.exe (Credential Guard - only if VBS enabled)
    │        └── fontdrvhost.exe (Font driver host)
    │
    └──> Session 1 (First User Session - Interactive Logon) - child smss.exe, exits
         ├── csrss.exe (Client/Server Runtime for user session)
         └── winlogon.exe (Windows Logon Manager)
             ├── LogonUI.exe (Logon Screen UI - exits after logon)
             ├── dwm.exe (Desktop Window Manager - GUI rendering)
             ├── fontdrvhost.exe (Font driver host)
             └── userinit.exe (User Shell Initialization - exits)
                 └── explorer.exe (Desktop, taskbar, start menu - no visible parent)
                     ├── OneDrive.exe (Cloud sync client, if enabled)
                     ├── ctfmon.exe (Language / IME services)
                     ├── SecurityHealthSystray.exe (Security tray icon)
                     └── User apps
                         ├── cmd.exe / powershell.exe
                         │   └── conhost.exe (Console Host)
                         └── notepad.exe, etc.
```
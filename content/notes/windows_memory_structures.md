---
title: Windows Memory Structures
date: 2026-12-15
category: Windows Forensics
summary: Reference of the Windows kernel structures used to track processes in memory (KPCR, KDBG, EPROCESS, DTB) and how DKOM hides a process, with pslist and psscan for detection.
topics: [Cheat Sheet]
tools: [Volatility]
source: Research note
---

# Windows Memory Structures

![Windows Memory Structures](/assets/notes/Windows_Memory_Structures_Infographic.svg)

**Chain:** `KPCR` → `KDBG` → `PsActiveProcessHead` → `EPROCESS list`

---

## KPCR (Kernel Processor Control Region)
- Kernel structure that stores processor-specific data.
- Each logical processor has its own KPCR.
- Holds a pointer to the KDBG.
- Memory forensic tools can locate either the KPCR or the KDBG.

## KDBG (Kernel Debugger Data Block)
- Maintained by the Windows kernel for debugging.
- References `PsActiveProcessHead`, the head of the active process list.

## EPROCESS (Executive Process Block)
- One per process, with pointers to its related data structures.
- `ActiveProcessLinks` (`LIST_ENTRY`) stores the Flink and Blink values.
- EPROCESS blocks form a **circular doubly linked list**.
- Following the list enumerates running processes. Only active processes appear.

| Component             | Description                               |
| --------------------- | ----------------------------------------- |
| `PsActiveProcessHead` | Head of the active process list           |
| `EPROCESS`            | Kernel structure representing a process   |
| `Flink`               | Forward link to the next list entry       |
| `Blink`               | Backward link to the previous list entry  |
| `ActiveProcessLinks`  | Links EPROCESS structures together        |

### What an EPROCESS points to
- **PEB:** executable, path, DLLs, command line
- **VAD:** virtual memory regions
- **Handles:** references to kernel objects (files, registry keys)
- **Threads:** ETHREAD, KTHREAD (scheduling), TEB (stack, TID)
- **Token:** security context (SIDs, privileges, groups)

## DTB (Directory Table Base)
- Identifies the page-table hierarchy of each process.
- Translates virtual addresses into physical addresses.
- Default is the kernel DTB from the Idle/System process. A custom address can be given.

## DKOM (Direct Kernel Object Manipulation)
- Modifies kernel objects directly in memory, with no footprint on disk.
- Can unlink a running process from the list.
- Hides it from Task Manager, Process Explorer and Process Hacker.

---

## Detecting DKOM

| Plugin   | How it works                          | Hidden process |
| -------- | ------------------------------------- | -------------- |
| `pslist` | Walks the `ActiveProcessLinks` list   | Missing        |
| `psscan` | Scans memory for EPROCESS structures  | Found          |

```bash
python3 vol.py -f memory.raw windows.pslist
python3 vol.py -f memory.raw windows.psscan
```

- A process in `psscan` but not in `pslist` is suspicious.
- Exited processes also show only in `psscan`, so check the exit time.
- `windows.psxview` compares several sources at once.

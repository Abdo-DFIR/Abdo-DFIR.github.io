---
title: Memory triage command sheet
date: 2026-10-15
category: Disk Analysis
summary: A concise command reference for initial Windows memory acquisition and triage.  A concise command reference for initial Windows memory acquisition and triage. A concise command reference for initial Windows memory acquisition and triage. A concise command reference for initial Windows memory acquisition and triage. A concise command reference for initial Windows memory acquisition and triage.
topics: [Memory, Volatility 3, Cheat Sheet]
tools: [Volatility 3]
source: Research note
sample: true
---

## Overview

This sheet provides common starting points for triaging a Windows memory image.

## Volatility 3 examples

```bash
vol.py -f memory.raw windows.pslist
vol.py -f memory.raw windows.pstree
vol.py -f memory.raw windows.netscan
vol.py -f memory.raw windows.malfind
vol.py -f memory.raw windows.cmdline
```

## Triage notes

- Confirm the image profile and Volatility plugin availability.
- Record process parents and network endpoints together.
- Export suspicious memory regions for deeper analysis.
- Preserve original hashes and collection metadata.

---
title: Windows logon artifact reference
date: 2026-10-25
category: Windows Forensics
summary: A quick reference for correlating Windows logon events across security telemetry.  A concise command reference for initial Windows memory acquisition and triage.
topics: [Event Logs, Cheat Sheet]
tools: [Event Viewer, Chainsaw]
source: Research note
sample: true
---

## Overview

Use this note to correlate Windows Security event logs and determine which account authenticated, how it logged on, and which host initiated the session.

## Key artifacts

Filter for successful logon events (event ID 4624), then review the account, logon type, source address, and timestamp. Compare nearby failed logons (event ID 4625) to distinguish isolated failures from a broader sequence.

```text
Event ID: 4624
Logon type: 10
Account: analyst-temp
Source address: 198.51.100.24
Time: 2026-10-25 02:19:42 UTC
```

## Correlation steps

1. Normalize timestamps to UTC before comparing events.
2. Correlate the account and source address with process and network telemetry.
3. Verify the logon type against the expected access method.
4. Record the evidence source and collection time for later reporting.

## Reference

- 4624: A successful logon occurred.
- 4625: A logon attempt failed.
- 4648: Explicit credentials were used.
- 4672: Special privileges were assigned to a logon.

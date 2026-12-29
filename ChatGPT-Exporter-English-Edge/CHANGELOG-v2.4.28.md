# ChatGPT Exporter 2.4.28

## Backup health

- Run a read-only quick or full audit from Backup overview. Check saved paths, file sizes, Markdown presence, conversation IDs, error responses and recorded SHA-256 hashes. Cancel the check or save private findings as JSON.
- Separate current, missing, failed, older and retired chats. Count file paths and references separately. Flag index changes during a check.
- Inspect ready work, retry times, local validation, disabled sources and shared failure limits. Open Library filters directly from the queue.

## Recovery and file reuse

- Restore matching portable state up to 128 MiB when browser state is absent. Rebuild missing Library rows from a matching catalog without promoting chat-only or historical records.
- Carry checked list timestamps forward only for matching bodies. Retain failed updates, verified retirements and newer revisions. A conflicting saved transcript can be recovered to a separate file.
- Resolve saved files before network pacing. Check a single local path for multiple references, reject conflicting identities and keep the original chat metadata when linking a verified Library image.
- Recognize native image pointers and distinguish embedded pages by message and position. Items without their own download route appear as manual.
- Share the two-failure budget and retry deadline between linked sources. Bulk retry skips saved, retired and historical files. Local search and server cooldowns spend no attempts.

## Large archives

- Reuse a bounded attachment list across turns of the same chat. Refresh it after revisions, interruptions and short-lived link expiry.
- Reuse live lookup tables, coalesce Library redraws and update browser cache summaries atomically. Batch local progress while persisting network results and failures.
- Avoid probing every attachment directory for metadata files. Keep ordinary uploaded files that happen to share an index name.
- Space large reports according to write time and flush on Stop. Preserve the Viewer catalogs, image settings, archive limits and manual duplicate removal.

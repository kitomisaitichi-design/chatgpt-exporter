<div align="center">

# ChatGPT Exporter
### Your conversations. Your files. Kept close.

**English Autopilot for Microsoft Edge · v2.4.28**

If Viewer metadata falls behind, chats and files keep saving. Use **Refresh Viewer metadata** in **Backup overview** to rebuild the Viewer copy from the saved indexes. A failed transcript or checkpoint write still pauses the run so you can fix it and resume.

In Library, turn on **Prioritize archives up to 125 MB** to include ZIP, RAR, 7z, TAR and common compressed variants from Library and chat attachments. Eligible archives get earlier file turns while chat scheduling and download cooldowns still apply.

[Download the extension](https://github.com/kitomisaitichi-design/chatgpt-exporter/releases/latest) · [Complete feature guide](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/FEATURES.md) · [Every version](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/HISTORY.md) · [Offline Chat Viewer](https://github.com/kitomisaitichi-design/chatgpt-viewer/releases/latest)

</div>

Back up available ChatGPT conversations as native JSON and readable Markdown. Save eligible uploads, generated files and images; reuse verified local copies; keep revisions and a queue you can resume. Everything goes into a folder you choose.

Version 2.4.24 removes the repeated folder-search step for new accounts: Connect searches existing permitted backups first, then prepares a dedicated account folder in a remembered location after a complete miss. It can renew an expired saved grant without asking you to find its path again. Background reconnects never create folders or prompt. Existing accounts, saved jobs and files stay separate. See CHANGELOG-v2.4.24.md.

Version 2.4.22 repairs the Viewer queue and passive watcher error “The database connection is closing.” The exporter reopens a closed local database, shares concurrent recovery and retains committed chats, index rows and settings. Interrupted writes remain visible failures and are never silently replayed. Keep the same extension installation and reload its existing Edge card; do not clear browser data. See CHANGELOG-v2.4.22.md.

Version 2.4.23 restores account-specific backup folders when reconnecting after an account switch. If no saved choice exists, it searches already granted backup parents for matching account/workspace metadata, including renamed and nested archives, then restores saved progress. Select a shared backup parent once to allow sibling discovery. It does not create folders while searching or infer account identity from names alone; ambiguous copies and expired grants need an explicit choice. See CHANGELOG-v2.4.23.md.

![Backup dashboard demonstration with fictional sample data](https://raw.githubusercontent.com/kitomisaitichi-design/chatgpt-exporter/main/docs/media/backup.gif)

*Actual extension UI, fictional sample data, edited playback. [High-resolution dashboard](https://raw.githubusercontent.com/kitomisaitichi-design/chatgpt-exporter/main/docs/media/dashboard.png) · [Demo details](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/DEMO.md).*

## Check a backup or a stalled queue

- In **Backup overview**, open **Queue details and recent progress**. See which chats and files are ready, which share a retry limit, how many paths have been checked and when work can resume. The filter buttons jump to matching Library rows.
- Open **Check local backup**. Choose **Quick** during a run or **Full** after stopping. Click **Run check**. Cancel at any time. **Save audit JSON** exports relative issue paths that can reveal private filenames.
- A full check verifies recorded hashes for indexed files and parses saved transcript JSON. Missing hashes, failed updates, absent paths and retired items have different meanings. Several references can point to one verified file. Neither check downloads, repairs or deletes anything.
- **Rescan local folders** can link or copy verified files from folders you granted. It also checks your existing backup and browser cache. If an indexed transcript has a conflicting hash, inspect it before retrying. Recovery saves a separate copy and leaves the changed file in place.
- An embedded page without a download route appears as **Manual**. A failed transfer uses the same two-attempt allowance across matching chat and Library entries. Retry only after access or the available source has changed.

## What it does

**New in 2.4.21:** Appearance offers Midnight, Graphite, Ocean, Forest, Plum, Paper, Sand and High Contrast, plus saved Compact/Comfortable spacing. Reset appearance retains your backup settings and progress. The section bar jumps to files, logs and setup; optional tools fold away and Need attention opens diagnostics. Theme controls work during backup/hold and in read-only tabs. Blank known-link input now gives validation before changing a queue. Retains the 2.4.19/2.4.20 revision and verified Library-byte fixes. [Complete appearance guide](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/APPEARANCE.md).

| Feature | What you get |
| --- | --- |
| **Chats and revisions** | Active, archived and project discovery; manual links/IDs; native JSON with available branches; selected-branch Markdown; content fingerprints and revision metadata. |
| **Resume and recovery** | Durable queues, local cache, portable checkpoints, nested-folder detection and reconciliation of actual saved files. |
| **Passive watching** | Observed replies/body changes, bounded recent checks and scheduled full scans while Edge, dashboard and connected ChatGPT tab remain open. |
| **One file workspace** | Uploaded/generated chat attachments and owned Library files share identity, content and failure memory while retaining independent sources. |
| **Small automatic downloads** | New transfers strictly below **10,000,000 bytes**; larger, connected-provider and unavailable items stay visible in manual-download catalogs. |
| **Images on or off** | Persistent image preference across chats and Library; existing saved images remain available. |
| **Verified reuse** | Native IDs and SHA-256 lookup; renamed identical bytes share a saved copy. Filename and size alone never prove equality. |
| **Safe deduplication** | Incremental background linking; manual removal of freshly verified exact duplicates with reference updates and recovery journal. |
| **Version evidence** | Numbered-copy families, source dates/revisions and preferred/review labels; distinct content and source history remain. |
| **Adaptive work** | Bounded turns for discovery, chats, files and validation; early Library downloads; visible wait reasons, Hold/Resume and six-minute activity yielding. |
| **Remembered failures** | Two shared remote failures park a file until explicit retry. Local permission/quota faults pause separately. |
| **Fast local indexing** | One shared build, incremental records, resumable candidate cursors, batch checkpoints and bounded background hashing. |
| **Files you can browse** | Search, filters, sorting, list/grid, pagination, source details and offline HTML catalogs. |
| **Viewer handoff** | Relative-path conversation/Library catalogs, shared files, retained sources and distinct versions for Offline Chat Viewer. |
| **Useful activity logs** | Search, severity/category filters, pause/follow, reset, filtered copy/TXT and retained-history JSON export. |
| **Update controls** | 12h / **24h default** / weekly / off checks; manual Check now; optional idle installation with verified assets and rollback. |

[Read every feature, control, limit and recovery rule →](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/FEATURES.md)

## See it in use

### Browse files, find versions, choose images

![Library search, filters, views and image controls](https://raw.githubusercontent.com/kitomisaitichi-design/chatgpt-exporter/main/docs/media/library.gif)

### Choose how updates happen

![Scheduled release checks and optional idle installation controls](https://raw.githubusercontent.com/kitomisaitichi-design/chatgpt-exporter/main/docs/media/updates.gif)

Checks notify in the dashboard by default. **Install automatically when idle** is off until enabled and requires a one-time grant to the loaded extension folder. Keep the dashboard open; backup must be stopped. Every replacement keeps a rollback copy. Local runtime edits, including Viewer adapters, produce a manual-update notice so they can be preserved.

### Find the event you need

![Activity search, categories and reset](https://raw.githubusercontent.com/kitomisaitichi-design/chatgpt-exporter/main/docs/media/logs.gif)

## Install in Edge

1. [Download the latest release](https://github.com/kitomisaitichi-design/chatgpt-exporter/releases/latest). Choose the named extension ZIP; its adjacent SHA-256 asset verifies the download.
2. Extract into a permanent folder. Locate **ChatGPT-Exporter-English-Edge**, containing manifest.json.
3. Open **edge://extensions**, enable **Developer mode**, select **Load unpacked**, then select that folder.
4. Open the exporter, connect to your signed-in ChatGPT account/workspace, and choose a backup folder.
5. Choose enabled sources, download/images preferences and export mode, then **Start / resume**. Leave Passive watcher on for continued checks.

No build tools are required. The GitHub source archives also work by selecting their extension subfolder.

**Updating manually:** stop backup, keep a copy of the existing extension folder, replace runtime files in the same location, Reload its existing Edge extension card and refresh the dashboard. Reconnect and resume the same backup. Preserve optional Viewer/custom patches separately. Do not clear browser data or replace the extension identity.

**Automatic installation:** enable the optional idle switch and choose the actual installed extension folder. It verifies release assets and original runtime files before writing, keeps .exporter-rollback snapshots, and reloads after success. Unsupported customizations defer to manual installation. [Full behavior and rollback](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/FEATURES.md#release-checks-and-optional-silent-installation).

## Bring your existing archive

Select an existing backup or its enclosing parent. Under **Reuse files you already have**, grant folders containing older exports or originals. Detection searches supported nested folders, prior indexes, IDs and verified hashes. Use **Rescan chats** for a chat discovery pass; local folder rescans are separate from extension release checks.

A saved-chat count is based on real validated transcript files, not the number of discovered links. The extension cannot access unselected Documents, Downloads or Desktop folders. A server file that is gone needs a verified local original or another accessible source route.

## Open it in Offline Chat Viewer

[Get the latest Viewer](https://github.com/kitomisaitichi-design/chatgpt-viewer/releases/latest), select the **complete backup root**, and open Files & Library. Keep JSON, Markdown, conversation index and attachments together. Exported catalog schemas remain compatible; source references and distinct versions are retained.

Historical full integration fixtures used Viewer 1.1.6. A fresh end-to-end import into the latest Viewer was not run for this patch. Optional local Viewer bridge patches must be preserved during a manual upgrade; silent installation defers when it finds modified runtime files.

## What is saved

| Output | Purpose |
| --- | --- |
| json/ and markdown/ | Retrieved conversations and readable selected branches |
| attachments/content/ | Hash-addressed saved binaries; original names remain in catalogs |
| conversation-index.json | Identity, revisions, source metadata and attachment references |
| attachments/library-index.json | Library inventory, paths, hashes, sources and status |
| attachments/library-catalog.html | Offline file browsing |
| attachments/manual-downloads.html / .json | Large, unavailable and unfinished files |
| export-report.json and portable-state.json | Progress, errors and portable queue/schedule |
| viewer-handoff.json | Viewer metadata and linked paths |

The cached-chat ZIP contains transcripts and queue/index metadata. Compress the **whole backup folder** to include file binaries and Library catalogs.

## Privacy, limits and verification

No analytics or chat-upload backend. Authentication stays in your signed-in ChatGPT page. Release checks contact GitHub for public metadata; optional installation downloads release assets. Private ChatGPT endpoints can change, and discovery only covers what enabled accessible routes expose.

[Validation and honest test boundaries](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/VALIDATION.md) · [Complete version history](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/HISTORY.md) · [Feature guide](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/docs/FEATURES.md) · [Third-party notices](https://github.com/kitomisaitichi-design/chatgpt-exporter/blob/main/ChatGPT-Exporter-English-Edge/THIRD-PARTY-NOTICES.md)

MIT-licensed repository code; bundled components keep their own licenses.

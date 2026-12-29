## ChatGPT Library

Leave **Auto backup** enabled in the Library panel. Library discovery and downloads interleave with chat text, bounded attachment passes and local validation; **Scan Library / resume** starts a scan or resumes its saved queue. Folder/list pagination and error states remain in portable state. Library inventory refreshes every three hours while the passive watcher is enabled. Library failures do not convert saved transcripts into failed chats.

Standard transfers must be **strictly less than 10,000,000 bytes**. Enabling **Prioritize archives up to 125 MB** allows supported archives through 125,000,000 bytes inclusive. Library and chat attachments share these limits. The exporter lists known oversized files for manual download and bounds unknown-size streams.

Use **10 MB or larger** to filter the dashboard, or **Save manual-download list** for a portable HTML list. Open the listed Library folder/source chat, find the filename and ID, and download it through ChatGPT. The manual list also records unavailable and permission-limited files for inspection. It opens ChatGPT pages rather than retaining expiring signed download URLs. Scanning supports known Library nodes and the Library query route; an unfamiliar response, repeated page or early end is reported as incomplete.

New saved files use `attachments/content/<sha256>/<compact-name>`; legacy Library and chat paths remain readable. Local reuse searches permitted locations and prior indexes by native file ID or expected hash, verifies bytes, and supports renamed copies. Names and sizes alone do not prove identity. **Retry unavailable files** explicitly reopens unavailable/transient file work; known files at the size boundary remain manual.

| Output | Purpose |
| --- | --- |
| `attachments/library-index.json` | Versioned file IDs, names, byte sizes, status, relative paths, SHA-256 and source chat IDs |
| `attachments/library-catalog.html` | Offline all-file catalog with links to saved files |
| `attachments/manual-downloads.html` / `.json` | Manual/unfinished items and links to their ChatGPT folder/source |
| `viewer-handoff.json` | Conversation source paths, linked files and Library inventory for viewer integration |

## Offline viewer interoperability

The exporter builds `viewer-handoff.json` from committed indexes in the same account folder. This copy can briefly lag during an export. If it fails, check **Activity** and use **Refresh Viewer metadata** in **Backup overview**. A failed refresh leaves the previous copy available. Opening a completed backup checks for missing or older metadata when folder access is available.

Point your **kitomisaitichi-design/chatgpt-viewer** at the complete backup folder, keeping `conversation-index.json`, `json/`, `markdown/` and `attachments/` together. Existing native conversation JSON, branches, IDs, timestamps, classifications and basenames keep their format. The conversation index attaches Library files where a source conversation ID is available. Unlinked Library files stay in the file catalog; they are not invented conversations.

The Viewer imports native conversations and reads the versioned chatgpt-exporter-viewer/v1 and chatgpt-library-index/v1 catalogs. Use Files & Library for local browsing and manual downloaded-copy imports. This patch preserves those schemas; a fresh full import into the latest Viewer was not rerun. Historical integration checks used Viewer 1.1.6. The saved HTML catalogs also work independently. The cached-chat ZIP remains a transcript export; compress the full backup folder to include saved Library binaries.

## Activity controls

Filter messages by search text, severity or category. **Pause log display** freezes only the displayed events; backups continue. Scrolling away from the bottom turns following off; **Jump to latest** resumes it. **Clear view** hides earlier events without deleting queue history, and **Show all / reset** restores them. Copy/TXT exports use the visible filter; full JSON exports use the retained history. Filters/follow preferences persist in the extension.

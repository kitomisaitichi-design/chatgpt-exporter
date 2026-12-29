# ChatGPT Exporter 2.4.27

- Build Viewer metadata in a worker from the saved conversation and Library indexes. A slow or rejected Viewer write leaves the backup queue free.
- Combine frequent changes into a single pending refresh. Discard superseded writes and refuse incomplete or mismatched indexes.
- Show a separate warning in **Backup overview** and details in **Activity**. Refresh from disk when the run finishes, when a finished backup reopens with stale metadata, or when you click **Refresh Viewer metadata**.
- Use compact JSON for automatic portable checkpoints and Viewer handoffs. Existing backup formats remain readable.
- Keep required writes blocking and identify the failed operation. A quota error can involve browser storage or disk space.

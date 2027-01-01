# Natino · Claude folder preview 246

Local branch codex/claude-folder is based on codex/mac-sandbox (245) and carries the previous sandbox and browser sign-out changes. The user confirmed launch and Markdown opening on 245. The current sandbox build has a separate app ID and storage. No real note data was inspected. No push, PR, installation, merge, Claude connection or change to either previous app.

- Preview at src-tauri/target/release/bundle/macos/Natino Claude Preview.app. Standalone reader at mcp/target/release/natino-reader. The local signature and sandbox entitlements verified. This preview has not been launched here.
- See docs/claude-folder.md. The dedicated folder is /Volumes/Work/Organized/02_Personal/Natino Claude. Created empty with owner-only permissions. Settings → Files → Claude is off by default.
- 238 of 244 JS tests passed normally, including 10 new ones. The same 6 localhost tests could not start the server in the restricted environment. Their assertions passed separately with the handler in memory. All 11 native tests and 3 helper tests passed. The helper's stdio tool discovery and rejection of edit_note verified. No live Firebase or Claude testing.
- Waiting for the user to test the preview with invented notes, including granting the folder, Test reader, locking, quitting and re-opening. Account match with browser remains unverified. Ask before connecting to Claude, installing, publishing, replacing an app or merging. No MCP write tools until review and approval. Build number provisional before PR.

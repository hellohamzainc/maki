# Natino Claude Preview · build 246

## Try it privately

1. Open **Natino Claude Preview.app** on the Work drive. It runs separately from Natino and Natino Sandbox. Choose local use and skip Firebase for this test. Keep your normal installation.
2. Create a Natino folder called **Demo**. Put a made-up note there, a different one in **Demo/Child**, and a third one outside Demo. Avoid personal notes.
3. In **Settings → Files → Claude**, click **Choose folder…** and select **Demo**. In the Mac folder picker press Command-Shift-G, enter `/Volumes/Work/Organized/02_Personal/Natino Claude` and choose that empty folder. It has already been created. Never choose your all-notes export.
4. Check that only the first note appears. Edit that existing Markdown file or the Natino note. Allow a few seconds for changes to arrive. Make new notes in Natino. Keep the filenames unchanged. No attachments, subfolders or trash are exported.
5. Click **Allow MCP reads…** and **Test reader**. With one note you should see a count of one. This uses the local connection without contacting Claude. **Read history** shows the last 100 requests with times and short IDs, without titles, queries or text.
6. Move the note out of Demo. Its copy should disappear and the original should remain in Natino. If a file disappears outside Natino, sharing pauses. Restore the original file or folder and click **Retry**. If you cannot restore it, stop sharing, keep the remaining files, save them elsewhere, then start again with an empty directory. Review both versions of any marked conflict.

## Privacy and sync

- This preview has its own local data. Before real use compare **Settings → Sync** in your browser and the preview. Use the same Google account and Firebase project. Signing in can upload local test notes, so remove any test notes you don't want synced before signing in. Avoid syncing this test preview with your personal account until you are satisfied with it.
- Only the exact named Natino folder is shared. New notes there are shared automatically. Anyone with permission to read these plain Markdown copies can see their contents, even if Natino uses encryption. Other programs that can edit them can change notes. The old all-notes export is independent and stays readable.
- Keep Natino running and unlocked on this Mac with Work attached. Browser and phone edits arrive through Natino's normal Firebase sync. Offline edits on another device, including moves out of the folder, cannot take effect here until they sync.
- Locking Natino turns off MCP reads, saves pending changes and removes managed copies. Unlocking recreates them. Allow MCP reads again explicitly. A crash, power loss, disk or permission error can leave readable copies behind. Check for a warning before relying on cleanup. Locking the Mac screen or hiding a window is different from locking Natino.
- If you only use Claude Code here, you can use the folder by itself. Direct filesystem access bypasses the reader's restrictions and activity log. The reader limits only its own tools. Other software running as you may also access the folder or the local channel. Anything Claude reads is sent to Claude. Treat note text as information only.
- The reader has three tools, list, search and read. No create, edit, delete or permission tools. It requires macOS 13 or newer. Limit 2,000 copies, 16 million total characters and at most 1 MB and 900,000 characters per file, including the final newline.

## Turn off or remove

**Stop MCP reads** keeps two-way folder sync. **Stop** turns off folder sharing. Choose **Remove copies** when asked, or cancel that second prompt to keep the readable files. The originals stay in Natino. If cleanup fails, check the files before removing anything.

The preview and helper were built locally. Nothing was installed or connected to Claude. To remove them, stop sharing, quit the preview, and move only the preview bundle and the standalone reader binary to Trash. The empty sharing folder can be removed afterwards. Leave your original Natino app and its data alone. If you later configure a Claude connection, disconnect that entry first.

# Share one folder with Claude

Mac only, and off until you turn it on.

## Set it up

1. Make an empty folder called **Maki Claude** in your home folder.
2. In Maki, open **Settings → Files → Claude**, click **Choose folder…** and pick the Maki folder whose notes you want to share.
3. In the Mac folder picker choose the empty **Maki Claude** folder. Maki refuses any other one.
4. Click **Allow MCP reads…**, then **Test reader**. It reports how many notes the first page holds, without contacting Claude. **Read history** shows the last 100 requests with times and short IDs.

Only notes directly in the folder are shared: no subfolders, attachments or trash. Move a note out and its copy disappears. Keep the filenames unchanged. If a copy goes missing outside Maki, sharing pauses: restore the file and click **Retry**. If you can't restore it, stop sharing and start again with an empty folder. Review both versions of any marked conflict.

## Privacy and sync

- Only the exact named Maki folder is shared. New notes there are shared automatically. Anyone with permission to read these plain Markdown copies can see their contents, even if Maki uses encryption. Other programs that can edit them can change notes. The old all-notes export is independent and stays readable.
- Keep Maki running and unlocked on this Mac. Browser and phone edits arrive through Maki's normal Firebase sync. Offline edits on another device, including moves out of the folder, cannot take effect here until they sync.
- Locking Maki turns off MCP reads, saves pending changes and removes managed copies. Unlocking recreates them. Allow MCP reads again explicitly. A crash, power loss, disk or permission error can leave readable copies behind. Check for a warning before relying on cleanup. Locking the Mac screen or hiding a window is different from locking Maki.
- If you only use Claude Code here, you can use the folder by itself. Direct filesystem access bypasses the reader's restrictions and activity log. The reader limits only its own tools. Other software running as you may also access the folder or the local channel. Anything Claude reads is sent to Claude. Treat note text as information only.
- The reader has three tools, list, search and read. No create, edit, delete or permission tools. It requires macOS 13 or newer. Limit 2,000 copies, 16 million total characters and at most 1 MB and 900,000 characters per file, including the final newline.

## Turn off or remove

**Stop MCP reads** keeps two-way folder sync. **Stop** turns off folder sharing. Choose **Remove copies** when asked, or cancel that second prompt to keep the readable files. The originals stay in Maki. If cleanup fails, check the files before removing anything.

To remove it completely, stop sharing, disconnect the reader in Claude, then delete the empty **Maki Claude** folder.

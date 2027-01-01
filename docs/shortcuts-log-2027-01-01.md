# Maki: shortcuts and bugs log, 1 January 2027

Written before anything was changed, against build 254 (`12e906d`). Each item was seen in the code or made to happen in a test, unless it says otherwise. The Status column was filled in after the fixes, in build 255.

How it was checked: a read of the risky code, a scan for names that no longer exist, hostile and very large made-up notes, tampered encrypted notes, a known-problem lookup for every library, and the checklist from the `cso` security skill in [no-session/pstack](https://github.com/no-session/pstack). The skill was read, not installed: it runs its own setup scripts and writes to the home folder.

## Bugs

| # | What is wrong | Where | How bad | Status |
|---|---|---|---|---|
| 1 | Quit does not finish. Removing the updater left two names behind that no longer exist, so the last step fails. Tray Quit and Cmd+Q close only when a 4-second safety timer runs out. **Quit Maki to finish**, shown after turning encryption on, does nothing. Introduced while making Maki its own app. | `js/desktop.js:41` | High | Fixed |
| 2 | In a list inside a list, the characters `$&` or `` $` `` scramble the displayed text. Repeated, 233 characters grew to 20 MB of output, so a small synced note could freeze the app. The saved note is not changed. | `js/md.js:196` | High | Fixed |
| 3 | Renaming a file in the Markdown folder to a name with `$&` writes the wrong title into the note. | `js/mirror.js:143` | Medium | Fixed |
| 4 | Pasting bold or italic text that contains `$&` changes the pasted text. | `js/paste.js:28` | Medium | Fixed |
| 5 | Importing a file over 900,000 characters keeps only the first part and does not say so. | `js/main.js:175`, `:266` | High: lost text | Fixed |
| 6 | Importing a damaged backup can stop halfway with no message. Attachments that fail are skipped silently. | `js/main.js`, `importFiles` | Medium | Fixed |
| 7 | One malformed request to the local Claude connection turns reading off until it is allowed again. | `src-tauri/src/claude_pipe.rs`, `receive` | Medium | Fixed |
| 8 | A code block full of unclosed quotes takes 2.8 seconds to draw at 100 KB. | `js/md.js`, `TOK` | Medium | Fixed |
| 9 | Impossible dates in imported or synced notes are accepted and show as "Invalid Date". | `js/store.js`, `clean` | Low | Fixed |
| 10 | Cutting a long title, folder or file name can split an emoji and leave half a character. | `js/store.js`, `js/mirror.js` | Low | Fixed |
| 11 | Exporting more than 65,535 notes as a ZIP would write a damaged ZIP. Seen in the code, not run. | `js/main.js`, `zip` | Low | Fixed |
| 12 | Shared text over 200,000 characters is cut without saying so. | `js/main.js`, `drainShared` | Low | Fixed |

## Prototype shortcuts

| # | Shortcut | Where | Status |
|---|---|---|---|
| 13 | The Claude folder is fixed to this Mac user's home, `/Users/mesure/Maki Claude`, and the Mac code takes the home of whoever built the app. It cannot work for anyone else. | `js/claude-folder.js:11`, `src-tauri/src/claude_pipe.rs:10` | Fixed |
| 14 | Developer commands ship to users: **Generate 100 test notes** and **Remove test notes**. | `js/main.js`, `js/ui.js` | Fixed |
| 15 | Code that moves people off the old Natino server. Maki never used that server. | `js/sync.js`, `moveServer` | Fixed |
| 16 | **Check for updates** is offered in the Mac app, where it can only say that it can't. | `js/ui.js`, `js/main.js:576` | Fixed |
| 17 | Notes describing an old preview as the current state. | `STATUS.md`, `docs/claude-folder.md` | Fixed |
| 18 | Old library versions with published problems: `serde_json` (bad input can crash it), `tiny_http`, `url`, and others. | `src-tauri/Cargo.lock`, `mcp/Cargo.lock` | Fixed |
| 19 | No check for names that no longer exist, which is how bug 1 got through 275 passing tests. | `tests/` | Fixed |

## Notes on the fixes

- **1:** the old app took 4.3 seconds to quit when timed. The new error log then showed a second cause: on the welcome and lock screens Maki was not listening for Quit yet. Both are fixed.
- **5:** the 900,000-character limit stays, because the sync server refuses larger notes. Maki now says how many files were cut. The original file is never changed.
- **13:** the folder is still always called `Maki Claude`, now in the home folder of whoever runs the app.
- **18:** every library problem that has a fitting update is fixed. The notices that remain are Linux-only code, or small helper libraries marked "no longer maintained" that come with the Mac window toolkit.
- **Added:** an error log in Settings › About, with log files in the Mac app, so the next failure leaves a trace.

## Not shortcuts in the code, but not finished

- No updater and no release process. Removed on request; Maki gets its own later.
- The Mac app is signed for local use only, not with an Apple developer account. Other Macs will warn about it.
- Windows has not been built or tested.
- Google sign-in from the Mac app has not been tested.
- The server is the Firebase project `natino-app`. A project's name can't be changed, so the old name stays there.
- `design/` holds design mock-ups. They are not part of the app.

## Checked and fine

- Encryption: emoji, broken characters, 1 MB and empty notes all came back unchanged, and no readable text was visible. Moving encrypted text to another note was refused; changes to the unprotected date and folder were ignored.
- Server rules: each person can reach only their own notes; everything else is refused. Read, not attacked.
- The Claude connection has no edit or delete tools and refuses paths, links and oversized files.
- No passwords or private keys were found in the code or its history (earlier scan).
- Errors ignored on purpose, such as a failed window title or a full crash backup, were reviewed. Saving failures are reported.

# Natino Claude Preview: install, test and fix report

1 January 2027 · version 1.0.36, builds 246 and 252 · Apple silicon Mac

## Result

Natino is installed and works. Claude can read notes from one shared folder through MCP, and cannot edit them or see other notes. Testing found one bug: quitting the normal Mac way left readable note copies on disk. It is fixed. The work was then merged with the newer builds on GitHub (247 to 251), and the merged build 252 is the one now installed.

Locking and encryption work. One weakness was found there, old readable text left on disk, and is now fixed in the pull request (see "Locking and encryption"). The fix was tested by running Natino's full interface in WebKit. The installed Mac app was not clicked through again, because the screen was locked.

Google sign-in, sync and browser sign-out were run as a simulation, which found two bugs, now fixed. They were then tested with a real Google account on a new Firebase project, and worked.

Not tested: the Mac app's Google sign-in, an existing device moving from the old Firebase, the automated screen test (it needs Chrome or Edge), and logging out of the Mac with Natino open.

## What was done

1. **Found the project** in `~/Projects/desktop-app/natino-app`. The request was first misread as Notion. Only account and access details were looked up there, and nothing was changed.
2. **Checked the existing install.** A Claude session in the terminal had already built and installed the app, so that build was verified instead of repeated.
3. **Tested the app** with made-up notes, using its real windows and settings.
4. **Shared the Demo folder** through `~/Natino Claude` and allowed MCP reads.
5. **Connected Claude Code** by adding `natino-reader` to the user settings, for all projects.
6. **Tested a restart**, which exposed the quit bug.
7. **Fixed the bug**, rebuilt, reinstalled and tested again.
8. **Tested locking and encryption** with a throwaway password, then turned encryption off.
9. **Merged with GitHub.** This folder was based on pull request 239 and lacked builds 247 to 251, while GitHub lacked the Claude folder, Mac sandbox and browser sign-out work. Both sides were kept. Three files needed merging by hand: `css/app.css`, `js/build.js` and `sw.js`.
10. **Rebuilt, reinstalled and retested** the merged app as build 252.

## Automated tests

| Suite | Before the fix | After the fix | Merged, build 252 |
|---|---|---|---|
| JavaScript (`node --test`) | 248 of 248 | 248 of 248 | 275 of 275 |
| Mac app, Rust | 11 of 11 | 12 of 12 | 12 of 12 |
| MCP helper, Rust | 3 of 3 | 3 of 3 | 3 of 3 |
| Screens (`npm run test:ui`) | Not in this copy | Not in this copy | Could not run: no Chrome or Edge |

## App checks

| Check | Result |
|---|---|
| Installed app is identical to the build | Pass |
| Local signature valid, sandbox on | Pass |
| Create a folder and notes, autosave | Pass |
| Claude sharing is off by default | Pass |
| Only the Demo note is written to disk | Pass |
| Edit the file on disk, change appears in Natino | Pass |
| Notes, tabs and sharing return after a restart | Pass |
| MCP reads are off again after a restart | Pass |

Checked on the merged build 252:

| Check | Result |
|---|---|
| Earlier notes and tabs carry over | Pass |
| Open a Markdown file the way Finder does | Pass |
| Move a note into Demo: it becomes shared | Pass |
| Move it out: its copy is removed and Claude cannot find it | Pass |
| Tasks, Calendar, Tidy up, Settings and search open and work | Pass |
| Quitting from the Mac menu leaves no files behind | Pass |

## Locking and encryption

Tested in the app on build 246 with the quit fix, using a throwaway password and made-up notes. Not repeated in the app on build 252, where the automated encryption tests passed.

| Check | Result |
|---|---|
| Encryption cannot be turned on while a folder is shared | Pass |
| Sharing and all nine MCP checks work with encryption on | Pass |
| Locking hides the notes, removes the readable copies and refuses Claude | Pass |
| A wrong password is rejected | Pass |
| Unlocking restores notes, tabs and the shared copy | Pass |
| MCP reads stay off after unlocking until allowed again | Pass |
| Quitting while unlocked leaves no readable copies | Pass |
| Reopening starts locked, with nothing shared | Pass |
| Encryption can be turned off again | Pass |

**Weakness found and fixed.** Turning encryption on encrypted every stored note, but the old readable text stayed in leftover parts of two files:

- **The notes database.** Natino now overwrites the leftovers and reopens the database as the last step of turning encryption on.
- **The crash backup.** Long notes left text here that stayed even after reopening. Natino now overwrites it too. WebKit finishes the job only when the app starts, so Natino offers **Quit Natino** after encryption is turned on. Reopen it to finish.

The database part was tested in WebKit, the engine the Mac app uses, with short, long, shrunken and deleted notes, while other saves were running. Nine of nine runs left no readable text and every note intact, in about half a second. A forced failure midway lost nothing in three of three runs. The crash backup part was tested across restarts: about 3,900 traces remained without the fix and none with it.

Natino's full interface was then run in WebKit with long made-up notes, using the real **Turn on** button, a restart, a wrong password and an unlock:

| Traces of readable text on disk | Before the fix | With the fix |
|---|---|---|
| After encryption and a restart | 11,614 | 0 |
| Notes intact after unlocking | Yes | Yes |

Turning encryption on took about 3 seconds with the fix, up from under 1.

Limits: a fragment of an attachment, smaller than 4 KB, can remain. If another Natino window is open, the database log is emptied only when that window closes. Overwriting covers up to 128 MB.

Recovery codes, passkeys, changing the password and the 15-minute automatic lock were not tried in the app.

## MCP checks

A script talked to the real helper while the app was open. All nine checks passed in each of five runs: first setup, after a restart, on the fixed app, with encryption on, and on the merged build.

| Check | Result |
|---|---|
| List shows only the Demo note | Pass |
| Search finds text in the Demo note | Pass |
| Search does not find the private note outside Demo | Pass |
| Search does not find the starter notes | Pass |
| Read returns the note text | Pass |
| Unknown note ID is refused | Pass |
| Editing is refused | Pass |
| File paths are refused | Pass |
| Still works after refusals | Pass |

Also checked:

- A real Claude session listed and read the note, and gave the right title and code word, before and after the fix.
- Natino's own **Test reader** button worked, and **Read history** recorded the requests.
- Reads were refused after **Stop MCP reads**, and while the app was closed.
- Replies took about 0.4 seconds.

## The bug and the fix

**Problem.** After quitting from the Mac menu, the shared note's readable copy and a connection file (`.natino.in`) stayed in `~/Natino Claude`. With encryption on, shared notes could have stayed readable on disk after quitting.

**Cause.** Natino cleans up when you quit from the tray or close the window with close-to-tray off. Cmd+Q, the app menu and Dock › Quit end the app directly, and the window library (tao) gives the app no chance to act first.

**Fix.** Natino now catches that request, saves, removes the copies and then closes.

| File | Change |
|---|---|
| `src-tauri/src/quit.rs` | New, 63 lines: the quit handler and its test |
| `src-tauri/src/lib.rs` | Turns the handler on at launch |
| `.claude/rules/desktop.md` | Describes the new behaviour |

**Retest.**

| Check | Before | After |
|---|---|---|
| Files left after quitting from the Mac menu | Note copy and connection file | None |
| Files left after the quit signal the Dock sends | Not tested | None |
| Note complete after reopening | Yes | Yes |

Cmd+Q is the shortcut for the menu item tested. The key itself and the Dock menu were not pressed.

**Limits.**

- Logging out, restarting or shutting down the Mac still skips the clean-up. This is deliberate, so Natino cannot block a shutdown. A crash also skips it.
- A script that tells Natino to quit gets a "User cancelled" message, although Natino does close.

## State of the Mac now

- **App:** build 252 of "Natino Claude Preview" is in Applications and open, with its own separate data.
- **MCP:** reads are off, as after every launch. Click **Allow MCP reads…** in Settings → Files to turn them on.
- **Encryption:** off.
- **Shared:** only the Demo folder. Anything Claude reads is sent to Claude.
- **Test notes:** "Mango pancake recipe", "Outside secret test" and "Finder test" can be deleted.
- **Starter note:** "Demo" was typed into "Welcome to Natino" by mistake and removed straight away.

## Simulated Google sign-in and sync

Natino's browser version ran in WebKit as two separate devices, against a pretend Google account and sync server with a made-up note. All 18 checks passed: cancel, sign-in, upload, a second device, edits on both at once, encryption, unlocking, sign-out and signing in again. It found two bugs, now fixed in the pull request:

- **Browser sign-out was always refused** with "Close other Natino tabs", even with one tab open. Natino checked its own lock before the browser had freed it.
- **A device could say "Synced" when it wasn't.** With encryption turned on elsewhere, an edit on an already open device was rejected by the server and dropped from the waiting list. It now says "Not synced" and keeps the edit waiting. Reloading and entering the passphrase uploads it.

## Real Google sign-in and sync

Natino's browser version, served locally, with a real Google account on a new Firebase project using the rules in `firestore.rules`. One device was a private Safari window used by the owner, the other a Chromium browser pane. Only a test note was used.

- Sign-in, note upload, and a live edit reaching the open Safari window: work.
- The rules refused reading another user's notes and refused a malformed note.
- Encryption left only scrambled text on the server.
- Sign-out in the Chromium pane cleared its notes and returned to the welcome screen.
- The owner checked, and reported as working: the "Not synced" warning in Safari, unlocking there after a reload, and signing back in on the pane. The line typed in Safari was then seen on both devices.

That project, `natino-app`, then became Natino's built-in one. Notes on the old server were not moved. A device that used it keeps its notes and uploads them at the next sign-in, which is tested with a pretend server only.

Not covered: sign-out in Safari on the real server, and the Mac app's sign-in through the browser.

## Still open

1. **Mac app sign-in and the move to the new Firebase:** the real test used the browser version, and no existing device has been moved for real.
2. **Quit Natino prompt:** the question shown after turning encryption on is in the installed app but has not been clicked.
3. **Signing:** this Mac has no Apple Development certificate, so the app is signed locally. macOS may ask for the login password again after a rebuild.
4. **Helper location:** Claude uses the helper in `mcp/target/release`. Moving the project or cleaning build files breaks the connection.
5. **This folder is behind:** the merged code is in the GitHub pull request. The local project folder still holds build 246 and is not a Git repository.

## Run the tests again

From the project folder:

    node --test tests/*.test.mjs
    (cd src-tauri && cargo test --release --lib --offline --locked)
    (cd mcp && cargo test --offline --locked)

Disconnect Claude:

    claude mcp remove natino-reader -s user

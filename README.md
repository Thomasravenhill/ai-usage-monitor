# AI Usage Monitor

A desktop dashboard for **Windows and macOS** that shows how much you're using Claude. Put it on a second monitor and see your Claude plan limits and Claude Code usage at a glance.

Everything runs on your own computer: no account, no cloud, no database.

## What it shows

- **Claude plan limits:** how much of your current 5-hour session and your weekly limit you've used, with a countdown to each reset. These are the same numbers `/usage` shows in Claude Code.
- **Claude Code usage:** tokens and estimated cost for today, the last 7 days, the last 30 days, all time and the last hour.
- **Charts:** usage per hour over the last 24 hours, and per day split by model (7, 30 or 90 days).
- **Tables:** usage per project, per model and per recent session.

The "API cost" figures are what the same usage would cost at Anthropic's pay-as-you-go API prices. On a Pro or Max plan you pay a flat subscription, so treat this as a value comparison, not a bill.

## Download

Go to the **[latest release](https://github.com/Thomasravenhill/ai-usage-monitor/releases/latest)** and, under **Assets**, download the file for your computer:

| Your computer | File |
|---|---|
| Windows 10 or 11 (64-bit) | `AI-Usage-Monitor-Setup-x.y.z.exe` |
| macOS 12 Monterey or later (Apple Silicon or Intel) | `AI-Usage-Monitor-x.y.z-mac.dmg` |

(`x.y.z` is the version number.)

**On both:**
- You need **[Claude Code](https://claude.com/claude-code)**, installed and used on the same computer. The app reads the usage logs Claude Code saves there.
- The plan-limit gauges also need you to be **signed in to Claude Code with a Claude Pro or Max plan**. API-only users still get every other part of the app.

## Install on Windows

1. Double-click the downloaded `.exe`.
2. Windows will probably show a blue **"Windows protected your PC"** screen, because the app isn't signed with a paid certificate. Click **More info**, then **Run anyway**.
3. Choose **Only for me**, click **Next**, keep the suggested folder and click **Install**.
4. Leave **Run AI Usage Monitor** ticked and click **Finish**.

The app opens and shows your usage within a few seconds. It also adds a desktop shortcut and a Start menu entry.

## Install on a Mac

1. Double-click the downloaded `.dmg`. In the window that opens, drag **AI Usage Monitor** onto the **Applications** folder.
2. Open **AI Usage Monitor** from your Applications folder.
3. macOS will say **"Apple could not verify 'AI Usage Monitor' is free of malware"**, because the app isn't notarised by Apple (that needs a paid Apple developer account). Click **Done**.
4. Open **System Settings → Privacy & Security** and scroll down to **Security**. Next to *"AI Usage Monitor" was blocked to protect your Mac*, click **Open Anyway**, enter your Mac password, then click **Open Anyway** again.
5. When the app starts, macOS asks: *security wants to use your confidential information stored in "Claude Code-credentials" in your keychain.* This is the app reading your Claude Code login so it can show your plan limits. Enter your **Mac login password** and click **Always Allow**, so it doesn't ask again.

You only do steps 3–5 once.

If macOS instead says **"AI Usage Monitor is damaged and can't be opened"**, open **Terminal** (in Applications → Utilities), paste the line below, press Return, and open the app again:

```
xattr -dr com.apple.quarantine "/Applications/AI Usage Monitor.app"
```

## Put it on your second monitor

- Drag the window onto the monitor you want and maximise it. It reopens there every time.
- Switch on **Always on top** (top right) to keep it above other windows.
- Switch on **Start with Windows** (Windows) or **Open at login** (Mac) to have it open automatically when you sign in.

## Everyday use

- The data refreshes on its own: Claude Code usage every 15 seconds, plan limits every 3 minutes. **Refresh** updates immediately.
- **Show** switches between estimated API cost and token counts. **Range** picks how many days the charts and tables cover.
- Hover over any bar to see its exact numbers. **Show table** lists the daily numbers as text.
- Closing the window keeps the app running in the background:
  - **Windows:** it's in the **system tray** (the small icons by the clock, possibly under the **^** arrow). Click the icon to bring the window back. To close the app completely, right-click the icon and choose **Quit**.
  - **Mac:** its gauge icon stays in the **menu bar** at the top right of the screen. Click it, or the app's Dock icon, to bring the window back. To close the app completely, press **⌘Q** or choose **Quit** from the menu-bar icon.

## Update or uninstall

- **Update:** download the newer file from the latest release and install it the same way. Your settings are kept. On a Mac, choose **Replace** when asked, and you may need to click **Always Allow** on the Keychain question again.
- **Uninstall on Windows:** **Settings → Apps → Installed apps → AI Usage Monitor → Uninstall**.
- **Uninstall on a Mac:** quit the app, then drag it from Applications to the Bin. To remove its settings too, delete `~/Library/Application Support/AI Usage Monitor`.

## Privacy

| What | Where it comes from | Does it leave your computer? |
|---|---|---|
| Tokens, costs, projects, sessions | Claude Code's log files in `~/.claude/projects` (Windows: `%USERPROFILE%\.claude\projects`) | No, they're read locally |
| Plan limits (session %, weekly %) | Your existing Claude Code login (Windows: `~/.claude/.credentials.json`; Mac: the Keychain item "Claude Code-credentials") | One small request to `api.anthropic.com` every 3 minutes, the same request Claude Code's `/usage` makes |

- The app only reads Claude Code's files. It never changes them, never changes or refreshes your login, and sends nothing anywhere else.
- On a Mac, the app reads the Keychain only when it needs the login: when it starts, and when the login has expired. It keeps the login in memory only, never on disk.
- Its own settings (window position, toggles) are saved in `%APPDATA%\AI Usage Monitor\settings.json` on Windows and in `~/Library/Application Support/AI Usage Monitor/settings.json` on a Mac.

## Troubleshooting

| You see | What to do |
|---|---|
| "Your Claude Code login has expired" | Open Claude Code once (and run any command); it refreshes the login. The app picks it up within 3 minutes, or immediately when you click **Refresh**. |
| "No Claude Code login found" | Sign in to Claude Code with your Claude account. |
| "Plan limits need access to your Claude Code login in the macOS Keychain" (Mac) | You clicked **Deny** on the Keychain question. Click **Refresh**, enter your Mac password and choose **Always Allow**. |
| "Plan limits unavailable" | The plan-limits request uses an internal endpoint that Anthropic doesn't document publicly, so it can change. Everything else keeps working. Check for a newer release. |
| All usage shows $0 / 0 tokens | You haven't used Claude Code on this computer yet, or you're signed in as a different user. |
| A model's cost shows $0 | It's a model the app doesn't have a price for yet. Its tokens are still counted. |

## Build it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```powershell
git clone https://github.com/Thomasravenhill/ai-usage-monitor.git
cd ai-usage-monitor
npm install
npm start          # run the app without installing
npm run check      # print a text summary of your usage in the terminal
npm run preview    # open the dashboard in a browser at http://127.0.0.1:4317
npm run dist:win   # build the Windows installer into dist\  (run on Windows)
npm run dist:mac   # build the Mac .dmg into dist/          (run on a Mac)
```

### Releasing a new version

Releases are built by GitHub Actions ([`.github/workflows/release.yml`](.github/workflows/release.yml)). It builds the Windows installer on a Windows machine and the Mac app on a Mac, then attaches both to a GitHub release.

1. Change `version` in `package.json`, and update `.github/release-notes.md`.
2. Commit, then tag and push: `git tag v1.2.0 && git push origin main v1.2.0`.
3. Watch the **Actions** tab. When both builds pass, the release appears with both files.

To build both without publishing anything, open **Actions → Build and release → Run workflow**.

If `npm start` says Electron failed to install: newer npm versions skip package setup scripts until you approve them. Run `npm install-scripts approve electron`, then `npm install` again.

### Project layout

| Path | What it does |
|---|---|
| `src/collector.js` | Reads Claude Code's logs (after the first scan, only new lines) |
| `src/limits.js` | Fetches plan limits using the existing Claude Code login (file on Windows, Keychain on a Mac) |
| `src/pricing.js` | Per-model API prices; update this when prices change |
| `src/snapshot.js` | Builds the totals, charts and tables |
| `src/main.js` | Window, tray icon, settings and refresh timers |
| `renderer/` | The dashboard page (plain HTML, CSS and JavaScript, no frameworks) |

## License

MIT. See [LICENSE](LICENSE).

This is an independent project. It is not made by or affiliated with Anthropic.

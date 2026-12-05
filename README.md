# AI Usage Monitor

A Windows desktop dashboard that shows how much you're using Claude. Put it on a second monitor and see your Claude plan limits and Claude Code usage at a glance.

Everything runs on your own PC: no account, no cloud, no database.

## What it shows

- **Claude plan limits:** how much of your current 5-hour session and your weekly limit you've used, with a countdown to each reset. These are the same numbers `/usage` shows in Claude Code.
- **Claude Code usage:** tokens and estimated cost for today, the last 7 days, the last 30 days, all time and the last hour.
- **Charts:** usage per hour over the last 24 hours, and per day split by model (7, 30 or 90 days).
- **Tables:** usage per project, per model and per recent session.

The "API cost" figures are what the same usage would cost at Anthropic's pay-as-you-go API prices. On a Pro or Max plan you pay a flat subscription, so treat this as a value comparison, not a bill.

## Install

### What you need

- **Windows 10 or 11** (64-bit).
- **[Claude Code](https://claude.com/claude-code)**, installed and used on the same PC. The app reads the usage logs Claude Code saves there.
- **To be signed in to Claude Code with a Claude Pro or Max plan**, for the plan limit gauges. API-only users still get every other part of the app.

### Steps

1. Go to the **[latest release](https://github.com/Thomasravenhill/ai-usage-monitor/releases/latest)** and download **`AI-Usage-Monitor-Setup-x.y.z.exe`** (the version number changes).
2. Double-click the downloaded file.
3. Windows will probably show a blue **"Windows protected your PC"** screen, because the app isn't signed with a paid certificate. Click **More info**, then **Run anyway**.
4. Choose **Only for me**, click **Next**, keep the suggested folder and click **Install**.
5. Leave **Run AI Usage Monitor** ticked and click **Finish**.

The app opens and shows your usage within a few seconds. It also adds a desktop shortcut and a Start menu entry.

### Put it on your second monitor

- Drag the window onto the monitor you want and maximise it. It reopens there every time.
- Switch on **Always on top** (top right) to keep it above other windows.
- Switch on **Start with Windows** to have it open automatically when you turn on your PC.

### Everyday use

- The data refreshes on its own: Claude Code usage every 15 seconds, plan limits every 3 minutes. **Refresh** updates immediately.
- **Show** switches between estimated API cost and token counts. **Range** picks how many days the charts and tables cover.
- Hover over any bar to see its exact numbers. **Show table** lists the daily numbers as text.
- Clicking **X** hides the app to the **system tray** (the small icons by the clock, possibly under the **^** arrow), and it keeps updating there. Click the tray icon to bring it back. To close it completely, right-click the tray icon and choose **Quit**.

### Update or uninstall

- **Update:** download the newer installer from Releases and run it. It replaces the old version and keeps your settings.
- **Uninstall:** Windows **Settings → Apps → Installed apps → AI Usage Monitor → Uninstall**.

## Privacy

| What | Where it comes from | Does it leave your PC? |
|---|---|---|
| Tokens, costs, projects, sessions | Claude Code's log files in `%USERPROFILE%\.claude\projects` | No, they're read locally |
| Plan limits (session %, weekly %) | Your existing Claude Code login | One small request to `api.anthropic.com` every 3 minutes, the same request Claude Code's `/usage` makes |

- The app only reads Claude Code's files. It never changes them, never changes or refreshes your login, and sends nothing anywhere else.
- Its own settings (window position, toggles) are saved in `%APPDATA%\AI Usage Monitor\settings.json`.

## Troubleshooting

| You see | What to do |
|---|---|
| "Your Claude Code login has expired" | Open Claude Code once (and run any command); it refreshes the login. The app picks it up within 3 minutes, or immediately when you click **Refresh**. |
| "No Claude Code login found" | Sign in to Claude Code with your Claude account. |
| "Plan limits unavailable" | The plan-limits request uses an internal endpoint that Anthropic doesn't document publicly, so it can change. Everything else keeps working. Check for a newer release. |
| All usage shows $0 / 0 tokens | You haven't used Claude Code on this PC yet, or you're signed in to Windows as a different user. |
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
npm run dist       # build the installer into dist\
```

If `npm start` says Electron failed to install: newer npm versions skip package setup scripts until you approve them. Run `npm install-scripts approve electron`, then `npm install` again.

### Project layout

| Path | What it does |
|---|---|
| `src/collector.js` | Reads Claude Code's logs (after the first scan, only new lines) |
| `src/limits.js` | Fetches plan limits using the existing Claude Code login |
| `src/pricing.js` | Per-model API prices; update this when prices change |
| `src/snapshot.js` | Builds the totals, charts and tables |
| `src/main.js` | Window, tray icon, settings and refresh timers |
| `renderer/` | The dashboard page (plain HTML, CSS and JavaScript, no frameworks) |

## License

MIT. See [LICENSE](LICENSE).

This is an independent project. It is not made by or affiliated with Anthropic.

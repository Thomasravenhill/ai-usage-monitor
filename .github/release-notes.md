## New in 1.1.0: macOS version

AI Usage Monitor now runs on **macOS** as well as Windows. The Mac version is a single download for both Apple Silicon (M1 and later) and Intel Macs. It lives in the menu bar and reads your Claude Code login from the macOS Keychain.

Also in this release:
- A new app icon that sits at the same size as other Dock icons.
- The login switch is labelled **Open at login** on a Mac.

## Download

Under **Assets** below:

| Your computer | Download |
|---|---|
| Windows 10 or 11 | `AI-Usage-Monitor-Setup-1.1.0.exe` |
| macOS 12 or later | `AI-Usage-Monitor-1.1.0-mac.dmg` |

## Install on Windows

1. Run the `.exe`. If Windows shows **"Windows protected your PC"**, click **More info**, then **Run anyway**.
2. Choose **Only for me**, then **Next**, **Install** and **Finish**.

## Install on a Mac

1. Open the `.dmg` and drag **AI Usage Monitor** onto **Applications**.
2. Open it from Applications. macOS will say it can't verify the app, because the app isn't notarised by Apple (that costs a paid Apple developer account). Click **Done**.
3. Open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to "AI Usage Monitor was blocked". Enter your Mac password, then click **Open Anyway** again.
4. When macOS asks whether **security** may use "Claude Code-credentials" in your keychain, enter your Mac password and click **Always Allow**. The plan-limit gauges need this.

If macOS says the app **"is damaged and can't be opened"**, open **Terminal**, run the command below, then open the app again:

```
xattr -dr com.apple.quarantine "/Applications/AI Usage Monitor.app"
```

**Requirements:** [Claude Code](https://claude.com/claude-code), installed and used on the same computer. The plan-limit gauges also need you to be signed in to Claude Code with a Pro or Max plan.

See the [README](https://github.com/Thomasravenhill/ai-usage-monitor#readme) for full instructions, privacy details and troubleshooting.

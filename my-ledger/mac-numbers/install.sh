#!/bin/bash
# Run once on your Mac:  bash install.sh        To stop:  bash install.sh uninstall
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="$HOME/Library/Application Support/Amar Hisab"
LABEL="net.chanchal.my-ledger"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "$1" = "uninstall" ]; then
  rm -f "$PLIST" "$DIR/sync.js" "$DIR/config.json"
  security delete-generic-password -s my-ledger-sync >/dev/null 2>&1 || true
  echo "Stopped. Your Numbers files are unchanged."; exit 0
fi
CONF="$HERE/../config.js"
[ -f "$CONF" ] || { echo "config.js was not found. Keep the mac-numbers folder inside my-ledger."; exit 1; }
pick() { sed -n "s/^[[:space:]]*\"*$1\"*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" "$CONF" | head -1; }
KEY="$(pick apiKey)"; PROJECT="$(pick projectId)"
if [ -z "$KEY" ] || [ -z "$PROJECT" ] || [ "$KEY" = "PASTE_HERE" ]; then echo "Fill in your Firebase values in config.js first."; exit 1; fi
mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
NUM="$HOME/Library/Mobile Documents/com~apple~Numbers/Documents"
[ -d "$NUM" ] && mkdir -p "$NUM/My Ledgers" || echo "No Numbers folder in iCloud Drive. Turn on iCloud Drive and open Numbers once."
cp "$HERE/sync.js" "$DIR/sync.js"
printf '{"apiKey":"%s","projectId":"%s"}' "$KEY" "$PROJECT" > "$DIR/config.json"
echo "Enter the email and password you use in the app."
read -r -p "Email: " LEDGER_EMAIL
read -r -s -p "Password (hidden while you type): " LEDGER_PASS; echo
export LEDGER_EMAIL LEDGER_PASS
osascript -l JavaScript "$DIR/sync.js" login >/dev/null || { echo "Sign-in failed. Check the email and password, then run this again."; exit 1; }
unset LEDGER_PASS
cat > "$PLIST" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>/usr/bin/osascript</string><string>-l</string><string>JavaScript</string><string>$DIR/sync.js</string></array>
<key>RunAtLoad</key><true/>
<key>StartInterval</key><integer>60</integer>
<key>StandardOutPath</key><string>/dev/null</string>
<key>StandardErrorPath</key><string>$DIR/error.log</string>
</dict></plist>
P
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Done. If your Mac asks to let osascript control Numbers, choose Allow."

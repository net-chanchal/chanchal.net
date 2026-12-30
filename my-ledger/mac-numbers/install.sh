#!/bin/bash
# Mac-এ একবার চালান:  bash install.sh        বন্ধ করতে:  bash install.sh uninstall
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="$HOME/Library/Application Support/Amar Hisab"
LABEL="net.chanchal.my-ledger"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "$1" = "uninstall" ]; then
  rm -f "$PLIST" "$DIR/sync.js" "$DIR/config.json"
  security delete-generic-password -s my-ledger-sync >/dev/null 2>&1 || true
  echo "বন্ধ করা হয়েছে। Numbers ফাইলটি যেমন ছিল তেমনই আছে।"; exit 0
fi
CONF="$HERE/../config.js"
[ -f "$CONF" ] || { echo "config.js পাওয়া যায়নি। mac-numbers ফোল্ডারটি my-ledger-এর ভেতরেই রাখুন।"; exit 1; }
pick() { sed -n "s/^[[:space:]]*\"*$1\"*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" "$CONF" | head -1; }
KEY="$(pick apiKey)"; PROJECT="$(pick projectId)"
if [ -z "$KEY" ] || [ -z "$PROJECT" ] || [ "$KEY" = "PASTE_HERE" ]; then echo "আগে config.js-এ Firebase-এর মানগুলো বসান।"; exit 1; fi
mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
NUM="$HOME/Library/Mobile Documents/com~apple~Numbers/Documents"
[ -d "$NUM" ] && mkdir -p "$NUM/My Ledgers" || echo "iCloud Drive-এ Numbers-এর ফোল্ডার পাওয়া যায়নি। iCloud Drive চালু করে Numbers একবার খুলুন।"
cp "$HERE/sync.js" "$DIR/sync.js"
printf '{"apiKey":"%s","projectId":"%s"}' "$KEY" "$PROJECT" > "$DIR/config.json"
echo "অ্যাপে যে ইমেইল ও পাসওয়ার্ড দিয়ে ঢোকেন, সেটি দিন।"
read -r -p "ইমেইল: " LEDGER_EMAIL
read -r -s -p "পাসওয়ার্ড (লেখার সময় দেখা যাবে না): " LEDGER_PASS; echo
export LEDGER_EMAIL LEDGER_PASS
osascript -l JavaScript "$DIR/sync.js" login >/dev/null || { echo "সাইন ইন হয়নি। ইমেইল-পাসওয়ার্ড দেখে আবার চালান।"; exit 1; }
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
echo "হয়ে গেছে। Mac Numbers নিয়ন্ত্রণের অনুমতি চাইলে Allow দিন।"

#!/bin/bash
# Keeps the online room worker running on this Mac.
#   scripts/install-online.sh          copy the worker out of Desktop (macOS blocks background jobs there) and start it
#   scripts/install-online.sh --undo   stop it. Rooms sent meanwhile wait online.
set -euo pipefail
label=com.my-set-builder.online
plist="$HOME/Library/LaunchAgents/$label.plist"
home="$HOME/.my-set-builder/app"
app="$(cd "$(dirname "$0")/.." && pwd)"
domain="gui/$(id -u)"
keys="$HOME/.my-set-builder/keys.env"

if [ "${1:-}" = --undo ]; then
  launchctl bootout "$domain/$label" 2>/dev/null || true
  [ -f "$plist" ] && mv "$plist" "$HOME/.my-set-builder/$label.plist.off"
  echo "Stopped. Start again with scripts/install-online.sh"
  exit 0
fi
node="$(command -v node || true)"
[ -n "$node" ] && [ "$("$node" -p "process.versions.node.split('.')[0]")" -ge 24 ] || { echo "Install Node 24 or newer first."; exit 1; }
for want in WORKER_KEY SITE; do
  grep -q "^$want=." "$keys" 2>/dev/null || { echo "Put $want in $keys first. See references/your-own-app.md"; exit 1; }
done
launchctl bootout "$domain/$label" 2>/dev/null || true
mkdir -p "$HOME/Library/LaunchAgents" "$home/public" "$HOME/.my-set-builder/logs"
chmod 700 "$HOME/.my-set-builder"
rsync -a --delete "$app/scripts" "$app/src" "$home/"
rsync -a "$app/public/people.json" "$home/public/"
[ -d "$app/.people" ] && rsync -a --delete "$app/.people" "$home/"
cp "$app/package.json" "$home/"
cat > "$plist" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>-c</string>
    <string>set -a; . "\$HOME/.my-set-builder/keys.env"; set +a; unset APP_KEY; exec "$node" scripts/online.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>$home</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$(dirname "$node"):/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Interactive</string>
  <key>ThrottleInterval</key><integer>15</integer>
  <key>StandardOutPath</key><string>$HOME/.my-set-builder/logs/online.log</string>
  <key>StandardErrorPath</key><string>$HOME/.my-set-builder/logs/online.log</string>
</dict></plist>
XML
plutil -lint -s "$plist"
launchctl bootstrap "$domain" "$plist"
echo "Running. Log: $HOME/.my-set-builder/logs/online.log"

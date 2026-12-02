#!/bin/zsh
# Install Bright Markets into an Obsidian vault on a Mac (or Linux).
# One line, in Terminal:
#   curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/Bright-Markets/main/install.sh | zsh
# Or double-click "Install Bright Markets.command".
# It downloads the latest release from GitHub, puts it in the vault you pick, turns it on,
# and, if you use BRAT, adds it to BRAT so it updates itself.
# Answers can be preset for scripts: BM_VAULT=/path/to/vault BM_YES=1.
set -e
REPO="${BM_REPO:-RobinsonArgo/Bright-Markets}"
ID="bright-markets"
BASE="${BM_RELEASE_URL:-https://github.com/$REPO/releases/latest/download}"

ask() { # ask "question" default -> REPLY
  if [[ -n "$BM_YES" ]]; then REPLY="$2"; return; fi
  print -n "$1 "
  if [[ -r /dev/tty ]]; then read -r REPLY < /dev/tty; else read -r REPLY; fi
  [[ -z "$REPLY" ]] && REPLY="$2"
  return 0
}

print "\nBright Markets: market data and a finance calculator in Obsidian\n"

# 1. Find the vault
VAULT="$BM_VAULT"
if [[ -z "$VAULT" ]]; then
  CONF="$HOME/Library/Application Support/obsidian/obsidian.json"
  [[ -f "$CONF" ]] || CONF="$HOME/.config/obsidian/obsidian.json"
  VAULTS=()
  if [[ -f "$CONF" ]]; then
    # every "path":"..." in Obsidian's list of vaults
    VAULTS=("${(@f)$(grep -o '"path":"[^"]*"' "$CONF" | sed 's/"path":"//; s/"$//' | sed 's/\\\//\//g')}")
  fi
  VAULTS=(${VAULTS:#})
  if (( ${#VAULTS} == 0 )); then
    ask "Drag your vault folder into this window (or type its path), then press Return:" ""
    VAULT="${REPLY//\\ / }"; VAULT="${VAULT%% }"; VAULT="${VAULT#\'}"; VAULT="${VAULT%\'}"
  elif (( ${#VAULTS} == 1 )); then
    VAULT="${VAULTS[1]}"
  else
    print "Your Obsidian vaults:"
    for i in {1..${#VAULTS}}; do print "  $i. ${VAULTS[$i]}"; done
    ask "Which one? [1]" "1"
    VAULT="${VAULTS[$REPLY]}"
  fi
fi
[[ -d "$VAULT" ]] || { print "Couldn't find the vault folder: $VAULT"; exit 1; }
print "✓ Vault: $VAULT"

# 2. Obsidian rewrites its plugin list when it quits, so it has to be closed while we change it
if [[ -z "$BM_YES" ]] && pgrep -x Obsidian >/dev/null 2>&1; then
  print "Obsidian is open. Quit it (Cmd+Q)."
  while pgrep -x Obsidian >/dev/null 2>&1; do sleep 1; done
fi

# 3. Download the latest release
CFG="$VAULT/.obsidian"
DIR="$CFG/plugins/$ID"
mkdir -p "$DIR"
for f in main.js manifest.json styles.css; do
  curl -fsSL -o "$DIR/$f" "$BASE/$f" || { print "Couldn't download $f from github.com/$REPO. Check your internet and try again."; exit 1; }
done
VER="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$DIR/manifest.json" | head -1)"
print "✓ Downloaded Bright Markets $VER"

# 4. Turn it on
LIST="$CFG/community-plugins.json"
if [[ ! -s "$LIST" ]]; then
  print '[\n  "bright-markets"\n]' > "$LIST"
elif ! grep -q "\"$ID\"" "$LIST"; then
  perl -0pi -e 's/\[\s*\]/["bright-markets"]/s or s/\s*\]\s*$/,\n  "bright-markets"\n]\n/s' "$LIST"
fi
print "✓ Turned on"

# 5. Updates through BRAT, if it's installed
BRAT="$CFG/plugins/obsidian42-brat/data.json"
if [[ -f "$BRAT" ]] && ! grep -q "$REPO" "$BRAT"; then
  perl -0pi -e 's/("pluginList"\s*:\s*\[)\s*\]/$1"'"${REPO//\//\\/}"'"]/s or s/("pluginList"\s*:\s*\[)/$1"'"${REPO//\//\\/}"'",/s' "$BRAT"
  print "✓ Added to BRAT, so it updates itself when Obsidian starts"
elif [[ ! -f "$BRAT" ]]; then
  print "  To get updates: run this installer again, or install BRAT and add $REPO."
fi

print "\nDone. Open Obsidian and click the chart icon (or Cmd+P → \"Open markets\")."
print "If plugins are off: Settings → Community plugins → Turn on community plugins.\n"

#!/bin/sh
# Sign and install the packaged app.
# - Signs with the "Draft Local Signing" identity from its own keychain
#   (~/Library/Keychains/draft-signing.keychain-db, password in
#   ~/.config/draft/signing-keychain.pass), so the signature is the same on every
#   build and macOS keeps privacy permissions such as Documents access. No
#   keychain prompts. Without that keychain it falls back to ad-hoc signing,
#   which macOS treats as a new app each time.
# - Signing happens in a temp folder because synced folders (iCloud Documents)
#   re-add Finder metadata that codesign rejects.
set -e
KC="$HOME/Library/Keychains/draft-signing.keychain-db"
PWF="$HOME/.config/draft/signing-keychain.pass"
tmp=$(mktemp -d)
ditto --norsrc --noextattr --noacl release/mac-arm64/Draft.app "$tmp/Draft.app"
xattr -cr "$tmp/Draft.app"
if [ -f "$KC" ] && [ -f "$PWF" ]; then
  security unlock-keychain -p "$(cat "$PWF")" "$KC"
  ID=$(security find-identity -p codesigning "$KC" | awk '/"Draft Local Signing"/ { print $2; exit }')
fi
if [ -n "$ID" ]; then
  codesign --force --deep --sign "$ID" --keychain "$KC" "$tmp/Draft.app"
else
  echo "No Draft signing keychain; using an ad-hoc signature (macOS will re-ask for folder access)."
  codesign --force --deep --sign - "$tmp/Draft.app"
fi
pkill -x Draft 2>/dev/null && sleep 1 || true
rm -rf /Applications/Draft.app
ditto "$tmp/Draft.app" /Applications/Draft.app
rm -rf "$tmp"
codesign -dr - /Applications/Draft.app 2>&1 | sed -n 's/^designated => /Signed: /p'
echo "Installed /Applications/Draft.app"

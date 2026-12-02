#!/bin/sh
# Sign and install the packaged app. Signing happens in a temp folder because
# synced folders (iCloud Documents) re-add Finder metadata that codesign rejects.
set -e
tmp=$(mktemp -d)
ditto --norsrc --noextattr --noacl release/mac-arm64/Draft.app "$tmp/Draft.app"
xattr -cr "$tmp/Draft.app"
codesign --force --deep --sign - "$tmp/Draft.app"
rm -rf /Applications/Draft.app
ditto "$tmp/Draft.app" /Applications/Draft.app
rm -rf "$tmp"
echo "Installed /Applications/Draft.app"

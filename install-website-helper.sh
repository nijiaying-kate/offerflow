#!/bin/sh
set -eu
umask 077
dir="$HOME/Library/Application Support/OfferFlow"
bundle="$dir/OfferFlowKeychain.app/Contents"
mkdir -p "$bundle/MacOS"
cat > "$bundle/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>OfferFlowKeychain</string>
<key>CFBundleName</key><string>OfferFlowKeychain</string>
<key>CFBundleIdentifier</key><string>local.offerflow.analytics-helper</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
swiftc "$(dirname "$0")/websiteKeychain.swift" -o "$bundle/MacOS/OfferFlowKeychain.new"
mv "$bundle/MacOS/OfferFlowKeychain.new" "$bundle/MacOS/OfferFlowKeychain"

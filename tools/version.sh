#!/usr/bin/env bash
# Regenerate the deploy-version marker so already-open pages auto-refresh once
# after a deploy. Run from the repo root after any CSS/JS/HTML change, before
# committing. It writes version.json and sets <meta name="app-ver"> on every page
# to a hash of all JS + CSS; the front-end (watchVersion in common.js) compares the
# two and reloads when they differ.
set -e
cd "$(dirname "$0")/.."
DV=$(cat assets/js/*.js assets/css/*.css | md5sum | cut -c1-8)
printf '{"v":"%s"}\n' "$DV" > version.json
for f in *.html; do
  grep -q 'name="app-ver"' "$f" || sed -i 's#\(<link rel="icon"[^>]*>\)#\1\n<meta name="app-ver" content="0">#' "$f"
done
sed -i "s/<meta name=\"app-ver\" content=\"[^\"]*\">/<meta name=\"app-ver\" content=\"$DV\">/g" *.html
echo "deploy version: $DV"

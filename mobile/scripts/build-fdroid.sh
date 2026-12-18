#!/bin/bash
# F-Droid buildserver build: their JDK/SDK (ANDROID_HOME), unsigned APK,
# no keystore, no local toolchain. JS bundles must already be regenerated
# from source by the recipe prebuild (npm ci + bundle scripts).
# Local test: ANDROID_HOME=mobile/toolchain/android-sdk bash mobile/scripts/build-fdroid.sh
set -euo pipefail
cd "$(dirname "$0")/.."          # mobile/
MOBILE="$PWD"
: "${ANDROID_HOME:?ANDROID_HOME must point at the Android SDK}"
BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
ANDROID_JAR="$(ls "$ANDROID_HOME"/platforms/android-*/android.jar | sort -V | tail -1)"
OUT="$MOBILE/build"; mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/res-compiled"
VERSION_NAME="$(node -p "require('../package.json').version")"
VERSION_CODE="$(grep -oE -- '--version-code [0-9]+' scripts/build-apk.sh | grep -oE '[0-9]+' | head -1)"
# 1. Compile resources
"$BT/aapt2" compile --dir app/src/main/res -o "$OUT/res-compiled/res.zip"
# 2. Stage assets (Drive backup prep module stays out, same as release build)
ASSETS_STAGE="$OUT/assets-stage"; rm -rf "$ASSETS_STAGE"; mkdir -p "$ASSETS_STAGE"
cp app/src/main/assets/* "$ASSETS_STAGE/"; rm -f "$ASSETS_STAGE/drive-backup.js"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml -A "$ASSETS_STAGE" \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --min-sdk-version 26 --target-sdk-version 34 "$OUT/res-compiled/res.zip"
# 3. Compile Java (vendored androidx.webkit WebViewAssetLoader subset,
#    exact pin 1.12.1, Apache-2.0, see vendor/androidx-webkit-1.12.1/)
WEBKIT_JAR="$MOBILE/vendor/androidx-webkit-1.12.1/webkit-assetloader-1.12.1.jar"
javac -encoding UTF-8 -source 17 -target 17 -cp "$ANDROID_JAR:$WEBKIT_JAR" \
  -d "$OUT/classes" app/src/main/java/io/venomeum/wallet/MainActivity.java
# 4. Dex
"$BT/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class') "$WEBKIT_JAR"
# 5. Add classes.dex + align (unsigned; F-Droid signs)
cd "$OUT/dex" && zip -q "$OUT/unsigned.apk" classes.dex && cd "$MOBILE"
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
mv "$OUT/aligned.apk" "$OUT/unsigned.apk"
echo "F-Droid unsigned APK: $OUT/unsigned.apk (v$VERSION_NAME code $VERSION_CODE)"

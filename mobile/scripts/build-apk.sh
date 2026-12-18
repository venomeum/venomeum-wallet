#!/bin/bash
# Venomeum Wallet Android build — no Gradle/RN: aapt2 + javac + d8 + apksigner.
# Toolchain (user-local, mobile/toolchain/): Temurin JDK 17, Android platform 34,
# build-tools 34.0.0 downloaded as official zips from dl.google.com
# (sdkmanager cannot traverse this VM's authenticated proxy).
set -euo pipefail
cd "$(dirname "$0")/.."
MOBILE="$PWD"
TC="$MOBILE/toolchain"
export JAVA_HOME="$TC/jdk"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$TC/android-sdk/build-tools/34.0.0"
ANDROID_JAR="$TC/android-sdk/platforms/android-34/android.jar"
OUT="$MOBILE/build"
mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/res-compiled"

# 1. Compile resources
"$BT/aapt2" compile --dir app/src/main/res -o "$OUT/res-compiled/res.zip"
# 2. Stage assets (Drive backup prep module stays in source, NOT bundled
#    in v0.4.8 until its OAuth-origin blocker is resolved)
ASSETS_STAGE="$OUT/assets-stage"
rm -rf "$ASSETS_STAGE"; mkdir -p "$ASSETS_STAGE"
cp app/src/main/assets/* "$ASSETS_STAGE/"
rm -f "$ASSETS_STAGE/drive-backup.js"
# Link resources + manifest + assets -> unsigned APK skeleton
"$BT/aapt2" link -o "$OUT/unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  -A "$ASSETS_STAGE" \
  --version-code 37 --version-name 0.5.5 \
  --min-sdk-version 26 --target-sdk-version 34 \
  "$OUT/res-compiled/res.zip"
# 3. Compile Java
# v0.5.4: vendored androidx.webkit WebViewAssetLoader subset
# (exact pin 1.12.1, Apache-2.0, see vendor/androidx-webkit-1.12.1/)
WEBKIT_JAR="$MOBILE/vendor/androidx-webkit-1.12.1/webkit-assetloader-1.12.1.jar"
javac -encoding UTF-8 -source 17 -target 17 -cp "$ANDROID_JAR:$WEBKIT_JAR" -d "$OUT/classes" \
  app/src/main/java/io/venomeum/wallet/MainActivity.java
# 4. Dex
"$BT/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class') "$WEBKIT_JAR"
# 5. Add classes.dex to APK
cd "$OUT/dex" && zip -q "$OUT/unsigned.apk" classes.dex && cd "$MOBILE"
# 6. Align
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
# 7. Keystore (created once; password file mode 600, never printed)
KS_DIR="$MOBILE/.keys"
mkdir -p "$KS_DIR"; chmod 700 "$KS_DIR"
if [ ! -f "$KS_DIR/release.keystore" ]; then
  PW=$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | head -c 32)
  printf '%s' "$PW" > "$KS_DIR/keystore-password.txt"
  chmod 600 "$KS_DIR/keystore-password.txt"
  keytool -genkeypair -keystore "$KS_DIR/release.keystore" -alias venomeum \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PW" -keypass "$PW" \
    -dname "CN=Venomeum, OU=Wallet, O=Venomeum, C=ID" >/dev/null 2>&1
  chmod 600 "$KS_DIR/release.keystore"
fi
PW=$(cat "$KS_DIR/keystore-password.txt")
# 8. Sign (v2+v3)
mkdir -p ~/workspace/your_files
"$BT/apksigner" sign --ks "$KS_DIR/release.keystore" --ks-key-alias venomeum \
  --ks-pass "pass:$PW" --key-pass "pass:$PW" \
  --out ~/workspace/your_files/venomeum-wallet-v0.5.5.apk "$OUT/aligned.apk"
# 9. Verify
"$BT/apksigner" verify --verbose --print-certs ~/workspace/your_files/venomeum-wallet-v0.5.5.apk
"$BT/aapt2" dump badging ~/workspace/your_files/venomeum-wallet-v0.5.5.apk | awk 'NR<=5'
ls -lh ~/workspace/your_files/venomeum-wallet-v0.5.5.apk
sha256sum ~/workspace/your_files/venomeum-wallet-v0.5.5.apk

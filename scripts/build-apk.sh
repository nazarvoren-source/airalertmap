#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD="${AIRGUARD_TOOLS:-$ROOT/.android-tools}"
PLATFORM_JAR="$BUILD/sdk/platforms/android-34/android.jar"
ANDROID_JAR="${ANDROID_JAR:-$PLATFORM_JAR}"
if [ ! -f "$ANDROID_JAR" ]; then ANDROID_JAR="$BUILD/android.jar"; fi
R8_JAR="${R8_JAR:-$BUILD/r8.jar}"
BT="$BUILD/android-14"
if [ ! -x "$BT/aapt" ]; then curl -fL --max-time 300 -s https://dl.google.com/android/repository/build-tools_r34-linux.zip -o "$BUILD/build-tools.zip" && (cd "$BUILD" && unzip -q -o build-tools.zip); fi
export PATH="$BT:$PATH"
SERVER_URL_VALUE="${AIRGUARD_BASE_URL:-https://3000-igu5mh2hilloa9xjs2n9o.e2b.app}"
rm -rf "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$ROOT/public/downloads"
if [ ! -f "$ANDROID_JAR" ]; then curl -fL https://repo.maven.apache.org/maven2/com/google/android/android/4.1.1.4/android-4.1.1.4.jar -o "$BUILD/android.jar"; ANDROID_JAR="$BUILD/android.jar"; fi
if [ ! -f "$R8_JAR" ]; then curl -fL https://storage.googleapis.com/r8-releases/raw/8.3.37/r8.jar -o "$R8_JAR"; fi
rm -f "$BUILD/airguard-unsigned.apk" "$BUILD/airguard-aligned.apk"
aapt package -f -m -J "$BUILD/gen" -A "$ROOT/android/app/src/main/assets" -M "$ROOT/android/app/src/main/AndroidManifest.xml" -S "$ROOT/android/app/src/main/res" -I "$ANDROID_JAR" -F "$BUILD/airguard-unsigned.apk"
cat > "$BUILD/gen/com/example/airalertmap/BuildConfig.java" <<EOF
package com.example.airalertmap;
public final class BuildConfig { public static final String SERVER_URL = "$SERVER_URL_VALUE"; }
EOF
javac -encoding UTF-8 -source 11 -target 11 -classpath "$ANDROID_JAR" -d "$BUILD/classes" "$BUILD/gen/com/example/airalertmap/R.java" "$BUILD/gen/com/example/airalertmap/BuildConfig.java" "$ROOT/android/app/src/main/java/com/example/airalertmap/"*.java
java -cp "$R8_JAR" com.android.tools.r8.D8 --min-api 26 --lib "$ANDROID_JAR" --output "$BUILD/dex" "$BUILD/classes/com/example/airalertmap/"*.class
(cd "$BUILD/dex" && aapt add -f "$BUILD/airguard-unsigned.apk" classes.dex)
zipalign -f -p 4 "$BUILD/airguard-unsigned.apk" "$BUILD/airguard-aligned.apk"
if [ ! -f "$BUILD/debug.keystore" ]; then keytool -genkeypair -keystore "$BUILD/debug.keystore" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=AirGuard Debug,O=AirGuard,C=UA'; fi
apksigner sign --ks "$BUILD/debug.keystore" --ks-pass pass:android --key-pass pass:android --out "$ROOT/public/downloads/AirAlertMap-debug.apk" "$BUILD/airguard-aligned.apk"
cp "$ROOT/public/downloads/AirAlertMap-debug.apk" "$ROOT/public/downloads/airguard.apk"
apksigner verify --verbose "$ROOT/public/downloads/AirAlertMap-debug.apk"
sha256sum "$ROOT/public/downloads/AirAlertMap-debug.apk" | tee "$ROOT/public/downloads/AirAlertMap-debug.apk.sha256"

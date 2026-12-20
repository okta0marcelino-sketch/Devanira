#!/usr/bin/env bash
set -euo pipefail
# SDK-only fallback for offline text capture. No network permission or shared credentials.
tools="${ANDROID_HOME:?}/build-tools/36.0.0"
jar="$ANDROID_HOME/platforms/android-36/android.jar"
out="$(mktemp -d)"
manifest=android-capture/AndroidManifest.xml
name=Devanira-Capture
sources=(android-capture/src)
if [[ ${1:-} == connected ]]; then
  manifest=android-capture/connected/AndroidManifest.xml
  sources+=(android-capture/connected)
  name=Devanira-Lite
fi
mkdir -p "$out"/{res/drawable-nodpi,java,classes,dex} reports
cp public/{fox,mark}.png "$out/res/drawable-nodpi/"
"$tools/aapt2" compile --dir "$out/res" -o "$out/res.zip"
"$tools/aapt2" link -o "$out/base.apk" --manifest "$manifest" --custom-package com.letsngoffice.devanira.capture -I "$jar" --java "$out/java" "$out/res.zip"
if command -v javac >/dev/null; then compiler=(javac --release 8); else compiler=(java -jar "${ECJ_JAR:?}" -1.8 -proc:none); fi
"${compiler[@]}" -classpath "$jar" -d "$out/classes" $(find "$out/java" "${sources[@]}" -name '*.java')
"$tools/d8" --lib "$jar" --min-api 26 --output "$out/dex" $(find "$out/classes" -name '*.class')
(cd "$out/dex" && zip -q "$out/base.apk" classes.dex)
"$tools/zipalign" 4 "$out/base.apk" "$out/aligned.apk"
keytool -genkeypair -keystore "$out/debug.jks" -alias debug -dname 'CN=Devanira Local Debug' -keyalg RSA -validity 365 -storepass android -keypass android
"$tools/apksigner" sign --ks "$out/debug.jks" --ks-pass pass:android --out "reports/$name.apk" "$out/aligned.apk"
"$tools/apksigner" verify --verbose "reports/$name.apk"
"$tools/aapt2" dump badging "reports/$name.apk" | sed -n '1,16p'

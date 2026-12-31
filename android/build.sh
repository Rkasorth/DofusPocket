#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${POCKET_HOST:?DNS name of the Cloudflare Access application}"
: "${ANDROID_JAR:?path to platforms/android-35/android.jar}"
: "${BUILD_TOOLS:?path to build-tools/35.0.0}"
: "${KEYSTORE:?path to signing keystore outside source control}"
: "${KS_PASS:?signing password}"
out=dist/android
mkdir -p "$out"/{assets,classes,dex}
python3 - "$POCKET_HOST" "$out/Endpoint.java" <<'PYHOST'
from pathlib import Path
import re,sys
host=sys.argv[1].lower()
if not re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)+',host):
    raise ValueError('Expected a DNS name without path or scheme')
Path(sys.argv[2]).write_text('package ch.rkasorth.dofuspocket; final class Endpoint { static final String HOST="'+host+'"; }')
PYHOST
cat app/phone/phone.css android/remote.css > "$out/assets/phone.css"
"$BUILD_TOOLS/aapt2" compile --dir android/res -o "$out/res.zip"
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml -A "$out/assets" -o "$out/base.apk" "$out/res.zip"
java -m jdk.compiler/com.sun.tools.javac.Main -encoding UTF-8 -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$out/classes" android/src/Remote.java "$out/Endpoint.java"
"$BUILD_TOOLS/d8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out"/classes/ch/rkasorth/dofuspocket/*.class
python3 - "$out" <<'PY'
from zipfile import ZipFile,ZIP_DEFLATED
from pathlib import Path
import sys
out=Path(sys.argv[1])
with ZipFile(out/'base.apk','a') as apk:
    apk.write(out/'dex/classes.dex','classes.dex',compress_type=ZIP_DEFLATED)
PY
"$BUILD_TOOLS/zipalign" -f 4 "$out/base.apk" "$out/aligned.apk"
apk=dist/DofusPocket-Android-1.0.apk
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --out "$apk" "$out/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$apk"
"$BUILD_TOOLS/aapt2" dump badging "$apk" | head -n 12

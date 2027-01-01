#!/usr/bin/env bash
# Runs after Capacitor creates the Android project: adds our notification code to it.
set -e
cd "$(dirname "$0")/.."
APP=android/app
PKG=$APP/src/main/java/com/blackbull/studio
[ -d "$PKG" ] || exit 0
cp native/*.java "$PKG/"
mkdir -p $APP/src/main/res/drawable
cp native/ic_stat_bull.xml $APP/src/main/res/drawable/
M=$APP/src/main/AndroidManifest.xml
if ! grep -q BbsMessagingService $M; then
  sed -i 's|<manifest |<manifest xmlns:tools="http://schemas.android.com/tools" |' $M
  sed -i 's|</application>|<service android:name=".BbsMessagingService" android:exported="false"><intent-filter><action android:name="com.google.firebase.MESSAGING_EVENT" /></intent-filter></service><service android:name="com.capacitorjs.plugins.pushnotifications.MessagingService" tools:node="remove" /><receiver android:name=".BbsActionReceiver" android:exported="false" /></application>|' $M
fi
grep -q firebase-messaging $APP/build.gradle || echo "dependencies { implementation 'com.google.firebase:firebase-messaging:24.1.0' }" >> $APP/build.gradle
echo "Notification code added"

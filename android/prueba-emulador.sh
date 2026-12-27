#!/usr/bin/env bash
# Instala el APK final en un emulador y recorre lo que no depende del servidor.
set -uo pipefail
see() { for _ in $(seq 25); do adb shell uiautomator dump /sdcard/v.xml >/dev/null 2>&1; adb shell cat /sdcard/v.xml 2>/dev/null | grep -q "$1" && { echo "ok   $1"; return 0; }; sleep 2; done; echo "FALTA $1"; adb shell cat /sdcard/v.xml | grep -oE 'text="[^"]+"' | head -20; adb logcat -d -b crash | tail -40; exit 1; }
adb install -r BeAModel.apk || exit 1
adb shell pm grant app.beamodel android.permission.POST_NOTIFICATIONS
adb shell am start -W -n app.beamodel/.MainActivity
see "Conecta con tu servidor"
tap() { B=$(adb shell cat /sdcard/v.xml | grep -oE "text=\"$1\"[^>]*bounds=\"\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]" | grep -oE '[0-9]+' | tail -4 | xargs); set -- $B; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); }
dump() { adb shell uiautomator dump /sdcard/v.xml >/dev/null 2>&1; }
# http no se admite: sigue en la misma pantalla
tap "https://servidor.tu-red.ts.net:8446"; sleep 1; adb shell input text "http://example.com"; adb shell input keyevent 66; sleep 3; see "Conecta con tu servidor"; see "http://example.com"
# una web https real carga dentro del WebView
adb shell input keyevent 123; for _ in $(seq 24); do adb shell input keyevent 67; done; adb shell input text "https://example.com"; adb shell input keyevent 66; see "Example Domain"
# compartir un enlace no rompe nada, y sin red sale la pantalla de aviso
adb shell am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "https://example.com/x" -n app.beamodel/.ShareActivity; sleep 4
adb shell am force-stop app.beamodel; adb shell svc wifi disable; adb shell svc data disable; sleep 4; adb shell pm clear app.beamodel; adb shell am start -W -n app.beamodel/.MainActivity; see "Conecta con tu servidor"
tap "https://servidor.tu-red.ts.net:8446"; sleep 1; adb shell input text "https://example.org"; adb shell input keyevent 66; see "No se llega a tu servidor"
if adb logcat -d -b crash | grep -q 'Process: app.beamodel'; then adb logcat -d -b crash | tail -60; exit 1; fi; echo "Sin cierres inesperados."

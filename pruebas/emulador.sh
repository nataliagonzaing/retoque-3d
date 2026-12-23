#!/bin/bash
# Instala la app en un celular virtual y la recorre como una persona
set -e
mkdir -p capturas
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
pip install -q websocket-client
python3 pruebas/emulador.py || { adb logcat -d -s Retoque3D AndroidRuntime chromium | tail -60; exit 1; }

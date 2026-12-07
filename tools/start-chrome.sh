#!/usr/bin/env bash
# 启动/重启 headless Chrome（软件 WebGPU），并等待 CDP 就绪
set -e
PROFILE="D:\\work\\biaozhu\\userFeedBack\\task-data\\47507\\workspace\\cdp-profile9444"
CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe"
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { \$_.CommandLine -match 'cdp-profile9444' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -Confirm:\$false }" 2>/dev/null || true
rm -rf "D:/work/biaozhu/userFeedBack/task-data/47507/workspace/cdp-profile9444"
"$CHROME" --headless=new --no-sandbox --enable-unsafe-webgpu --enable-unsafe-swiftshader \
  --disable-gpu-blocklist --disable-crash-reporter \
  --user-data-dir="$PROFILE" --remote-debugging-port=9444 about:blank &
for i in $(seq 1 40); do
  curl -s -o /dev/null http://127.0.0.1:9444/json/version && { echo "CHROME READY"; exit 0; }
  sleep 0.5
done
echo "CHROME FAILED TO START"; exit 1

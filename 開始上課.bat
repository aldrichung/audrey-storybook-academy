@echo off
chcp 65001 >nul
title Audrey繪本學堂 - 本機與區網平板伺服器
pushd "%~dp0"

echo ==============================================================
echo   Audrey繪本學堂 — 同步雲端最新課程...
echo ==============================================================
git pull --ff-only
if errorlevel 1 (
  echo.
  echo [提醒] 無法連線同步或有本機未提交修改，將直接使用本機現有繪本啟動。
  echo.
)

powershell -NoProfile -ExecutionPolicy Bypass -File ".\server.ps1"
if errorlevel 1 (
  echo.
  echo [ERROR] 啟動伺服器失敗（exit code %ERRORLEVEL%）。
  pause
)
popd

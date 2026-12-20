@echo off
setlocal
title Audrey Storybook Academy - Local Server
pushd "%~dp0"

echo ==============================================================
echo   Audrey Storybook Academy - Local ^& LAN Server
echo ==============================================================

if exist ".git" (
  where git >nul 2>&1
  if not errorlevel 1 (
    echo [1/2] Syncing latest lessons from GitHub...
    git pull --ff-only
    if errorlevel 1 (
      echo.
      echo [WARN] Could not sync from GitHub. Starting with local lessons.
      echo.
    )
  ) else (
    echo [INFO] git not found in PATH. Starting with local lessons.
  )
) else (
  echo [INFO] Local folder is not a git repo. Starting with local lessons.
)

echo [2/2] Starting local web server...
set "PS_EXE=powershell"
where powershell >nul 2>&1
if errorlevel 1 (
  if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" (
    set "PS_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
  ) else (
    where pwsh >nul 2>&1
    if not errorlevel 1 (
      set "PS_EXE=pwsh"
    )
  )
)

"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -File ".\server.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERROR] Server exited with code %EXIT_CODE%.
  pause
)

popd
endlocal

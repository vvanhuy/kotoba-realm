@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
if exist "%SCRIPT_DIR%server.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%server.ps1"
) else (
  echo Cannot find server.ps1 next to this launcher.
  pause
  exit /b 1
)
if errorlevel 1 pause

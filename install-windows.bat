@echo off
rem Leil Chakira - one-time Windows setup: creates the desktop / Start-menu shortcut.
rem ASCII only on purpose; all Hebrew messages are shown by scripts\windows\install.ps1.
setlocal
cd /d "%~dp0"
echo Leil Chakira: setting up. A message window will open when it is done...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\install.ps1"
if errorlevel 1 (
  echo.
  echo Setup did not finish. See the message above, or README.md.
  pause
)
endlocal

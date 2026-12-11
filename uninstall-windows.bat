@echo off
rem Leil Chakira - removes the desktop / Start-menu shortcuts. The folder and saved games stay.
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\uninstall.ps1"
if errorlevel 1 pause
endlocal

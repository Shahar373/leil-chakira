@echo off
rem Leil Chakira - run with a visible console (troubleshooting). The desktop shortcut runs the same thing hidden.
rem Flags are passed on to scripts\start.mjs, for example:  start-windows.bat --port 8090
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\launch.ps1" -Console %*
if errorlevel 1 pause
endlocal

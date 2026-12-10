' Leil Chakira - hidden launcher used by the desktop shortcut (no console window).
' ASCII only on purpose. All logic and Hebrew messages live in launch.ps1.
Option Explicit
Dim sh, fso, here, cmd
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & here & "\launch.ps1"""
sh.CurrentDirectory = fso.GetParentFolderName(fso.GetParentFolderName(here))
sh.Run cmd, 0, False

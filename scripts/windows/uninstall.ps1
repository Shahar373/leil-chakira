# ליל חקירה - הסרת הצלמיות משולחן העבודה ומתפריט התחל. התיקייה והמשחקים השמורים נשארים.
. (Join-Path $PSScriptRoot 'common.ps1')
try {
  $removed = 0
  foreach ($folder in @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))) {
    $lnk = Join-Path $folder ($script:AppName + '.lnk')
    if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force; $removed++ }
  }
  if ($removed -gt 0) { $text = 'הצלמיות הוסרו.' } else { $text = 'לא נמצאו צלמיות להסרה.' }
  Show-Msg "$text`n`nתיקיית המשחק והמשחקים השמורים (data) נשארו במקומם. כדי למחוק הכול, מוחקים את התיקייה." 'OK' 'Information' | Out-Null
  exit 0
} catch {
  Show-Msg "ההסרה לא הצליחה:`n$($_.Exception.Message)" 'OK' 'Error' | Out-Null
  exit 1
}

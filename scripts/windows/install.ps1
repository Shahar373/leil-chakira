# ליל חקירה - התקנה חד־פעמית ב-Windows: Node (אם חסר), רכיבי השרת, וצלמית על שולחן העבודה ובתפריט התחל.
# בלי הרשאות מנהל, בלי שירות ובלי הפעלה אוטומטית: המשחק רץ רק כשפותחים אותו.
. (Join-Path $PSScriptRoot 'common.ps1')

function New-GameShortcut([string]$Folder) {
  $ws = New-Object -ComObject WScript.Shell
  # יוצרים בשם זמני באותיות לטיניות ואז משנים שם: כך השם העברי לא תלוי בדף הקוד של המערכת
  $tmp = Join-Path $Folder ('leil-chakira-' + [guid]::NewGuid().ToString('N') + '.lnk')
  $vbs = Join-Path $script:Root 'scripts\windows\launch.vbs'
  $s = $ws.CreateShortcut($tmp)
  $s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
  $s.Arguments = '"' + $vbs + '"'
  $s.WorkingDirectory = $script:Root
  $s.IconLocation = (Join-Path $script:Root 'scripts\windows\leil-chakira.ico') + ',0'
  $s.Description = 'Leil Chakira'
  $s.WindowStyle = 1
  $s.Save()
  # בדיקה שהנתיב נשמר כמו שהוא (נתיב עם אותיות שאינן בדף הקוד של המערכת עלול להשתבש)
  $back = $ws.CreateShortcut($tmp)
  $ok = ($back.Arguments -eq $s.Arguments) -and ($back.WorkingDirectory -eq $script:Root)
  $final = Join-Path $Folder ($script:AppName + '.lnk')
  Move-Item -LiteralPath $tmp -Destination $final -Force
  return $ok
}

try {
  $node = Get-NodeOrOffer
  if (-not $node) { exit 1 }

  $status = New-Status 'מתקינים את רכיבי המשחק… (דורש אינטרנט, פחות מדקה)'
  try {
    & $node (Join-Path $script:Root 'scripts\start.mjs') --prepare
    $code = $LASTEXITCODE
  } finally { Close-Status $status }
  if ($code -ne 0) {
    Show-Msg "התקנת רכיבי המשחק לא הצליחה.`nבדקו את החיבור לאינטרנט והפעילו שוב את install-windows.bat.`n`nפרטים: data\launcher.log" 'OK' 'Error' | Out-Null
    exit 1
  }

  $ok = New-GameShortcut ([Environment]::GetFolderPath('DesktopDirectory'))
  try { $ok = (New-GameShortcut ([Environment]::GetFolderPath('Programs'))) -and $ok } catch { }
  if (-not $ok) {
    Show-Msg "הצלמית נוצרה, אבל ייתכן שהנתיב לתיקיית המשחק לא נשמר נכון.`nאם המשחק לא נפתח מהצלמית: העבירו את התיקייה לנתיב באותיות לטיניות (למשל C:\leil-chakira) והפעילו שוב את install-windows.bat." 'OK' 'Warning' | Out-Null
  }

  $msg = "ההתקנה הסתיימה.`n`nעל שולחן העבודה יש עכשיו צלמית ״ליל חקירה״. מכאן והלאה פותחים את המשחק ממנה.`n`nבהפעלה הראשונה Windows ישאל אם לאפשר ל-Node.js גישה לרשת: מסמנים ״רשתות פרטיות״ ולוחצים ״אפשר גישה״. בלי זה הטלפונים לא יתחברו.`n`nלפתוח את המשחק עכשיו?"
  if ((Show-Msg $msg 'YesNo' 'Information') -eq 'Yes') {
    Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\wscript.exe') -ArgumentList ('"' + (Join-Path $script:Root 'scripts\windows\launch.vbs') + '"') -WorkingDirectory $script:Root
  }
  exit 0
} catch {
  Show-Msg "ההתקנה נעצרה:`n$($_.Exception.Message)" 'OK' 'Error' | Out-Null
  exit 1
}

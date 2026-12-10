# ליל חקירה - הפעלה ב-Windows. הצלמית מריצה את הקובץ הזה נסתר (דרך launch.vbs); start-windows.bat מריץ אותו עם מסוף (-Console).
# מוצא Node (או מציע להוריד), מריץ את scripts\start.mjs וממתין. אם משהו נכשל: חלון הודעה בעברית והפניה ליומן.
param(
  [switch]$Console,
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest
)
. (Join-Path $PSScriptRoot 'common.ps1')

$log = Join-Path $script:Root 'data\launcher.log'
try {
  $node = Get-NodeOrOffer
  if (-not $node) { exit 1 }
  Set-Location -LiteralPath $script:Root
  $nodeArgs = @((Join-Path $script:Root 'scripts\start.mjs'))
  if ($Rest) { $nodeArgs += $Rest }
  # המסוף של התהליך הזה נסתר (או גלוי, במצב -Console), ו-Node יורש אותו
  & $node @nodeArgs
  $code = $LASTEXITCODE
} catch {
  Show-Msg "המשחק לא נפתח:`n$($_.Exception.Message)" 'OK' 'Error' | Out-Null
  exit 1
}

if ($code -eq 0) { exit 0 }
switch ($code) {
  2 { $why = 'התקנת רכיבי המשחק לא הצליחה. בהפעלה הראשונה דרוש חיבור לאינטרנט.' }
  3 { $why = 'השרת של המשחק לא עלה, או נעצר שוב ושוב.' }
  4 { $why = 'גרסת Node.js שבמחשב ישנה מדי (דרושה 18 ומעלה). מעדכנים מהאתר nodejs.org.' }
  default { $why = "המשחק נסגר בגלל תקלה (קוד $code)." }
}
$text = "$why`n`nהמשחק השמור לא נפגע: בהפעלה הבאה אפשר להמשיך ממנו.`n`nלפתוח את יומן ההפעלה (data\launcher.log)?"
if ((Test-Path -LiteralPath $log) -and ((Show-Msg $text 'YesNo' 'Error') -eq 'Yes')) {
  Start-Process -FilePath 'notepad.exe' -ArgumentList ('"' + $log + '"')
} elseif (-not (Test-Path -LiteralPath $log)) {
  Show-Msg $why 'OK' 'Error' | Out-Null
}
exit $code

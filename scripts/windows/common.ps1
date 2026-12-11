# ליל חקירה - פונקציות משותפות לסקריפטים של Windows (install / launch / uninstall).
# הקובץ שמור ב-UTF-8 עם BOM ועם CRLF, כדי ש-Windows PowerShell 5.1 יקרא את העברית נכון.
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$script:Root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$script:AppName = 'ליל חקירה'
$script:NodeMin = 18

# חלון הודעה בעברית (מיושר לימין, תמיד מעל שאר החלונות). מחזיר את הכפתור שנלחץ: 'OK' / 'Yes' / 'No'
function Show-Msg([string]$Text, [string]$Buttons = 'OK', [string]$Icon = 'Information') {
  $owner = New-Object System.Windows.Forms.Form
  $owner.TopMost = $true
  $opts = [System.Windows.Forms.MessageBoxOptions]::RtlReading -bor [System.Windows.Forms.MessageBoxOptions]::RightAlign
  try {
    return [string][System.Windows.Forms.MessageBox]::Show($owner, $Text, $script:AppName,
      [System.Windows.Forms.MessageBoxButtons]$Buttons, [System.Windows.Forms.MessageBoxIcon]$Icon,
      [System.Windows.Forms.MessageBoxDefaultButton]::Button1, $opts)
  } finally { $owner.Dispose() }
}

# חלון התקדמות קטן. מחזירים אותו כדי לעדכן טקסט (Set-Status) ולסגור (Close-Status)
function New-Status([string]$Text) {
  $f = New-Object System.Windows.Forms.Form
  $f.Text = $script:AppName
  $f.Width = 520; $f.Height = 170
  $f.StartPosition = 'CenterScreen'
  $f.FormBorderStyle = 'FixedDialog'
  $f.MaximizeBox = $false; $f.MinimizeBox = $false; $f.ControlBox = $false
  $f.TopMost = $true
  $f.RightToLeft = 'Yes'; $f.RightToLeftLayout = $true
  $l = New-Object System.Windows.Forms.Label
  $l.Dock = 'Fill'; $l.TextAlign = 'MiddleCenter'
  $l.Font = New-Object System.Drawing.Font('Segoe UI', 12)
  $l.Text = $Text
  $f.Controls.Add($l)
  $f.Tag = $l
  $f.Show(); $f.Refresh()
  [System.Windows.Forms.Application]::DoEvents()
  return $f
}
function Set-Status($Form, [string]$Text) {
  if ($Form) { $Form.Tag.Text = $Text; $Form.Refresh(); [System.Windows.Forms.Application]::DoEvents() }
}
function Close-Status($Form) {
  if ($Form) { $Form.Close(); $Form.Dispose() }
}

function Get-NodeMajor([string]$Exe) {
  try {
    $v = & $Exe -v 2>$null
    if ("$v" -match '^v(\d+)\.') { return [int]$Matches[1] }
  } catch { }
  return 0
}

# Node שהורד לתיקיית runtime, ואם אין: Node שמותקן במחשב (PATH). מחזיר נתיב מלא או $null
function Find-Node {
  $local = Join-Path $script:Root 'runtime\node\node.exe'
  if ((Test-Path -LiteralPath $local) -and ((Get-NodeMajor $local) -ge $script:NodeMin)) { return $local }
  $cmd = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd -and ((Get-NodeMajor $cmd.Path) -ge $script:NodeMin)) { return $cmd.Path }
  return $null
}

# מוריד Node LTS נייד (zip רשמי מ-nodejs.org) לתיקיית runtime\node, בלי התקנה ובלי הרשאות מנהל.
# מאמת SHA-256 מול SHASUMS256.txt. זורק שגיאה אם משהו נכשל.
function Install-PortableNode {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Windows של 32 סיביות לא נתמך' }
  $arch = 'x64'
  if (($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') -or ($env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')) { $arch = 'arm64' }
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $status = New-Status 'מחפשים את הגרסה העדכנית של Node.js…'
  $rt = Join-Path $script:Root 'runtime'
  $zip = $null
  try {
    $wc = New-Object System.Net.WebClient
    $wc.Encoding = [System.Text.Encoding]::UTF8
    $index = $wc.DownloadString('https://nodejs.org/dist/index.json') | ConvertFrom-Json
    $rel = $index | Where-Object { $_.lts -and ($_.files -contains "win-$arch-zip") } | Select-Object -First 1
    if (-not $rel) { throw 'לא נמצאה גרסת LTS מתאימה' }
    $ver = [string]$rel.version
    if ($ver -notmatch '^v\d+\.\d+\.\d+$') { throw 'מספר גרסה לא צפוי' }
    $name = "node-$ver-win-$arch"
    $base = "https://nodejs.org/dist/$ver"
    New-Item -ItemType Directory -Force -Path $rt | Out-Null
    $zip = Join-Path $rt "$name.zip"
    $task = $wc.DownloadFileTaskAsync("$base/$name.zip", $zip)
    while (-not $task.IsCompleted) {
      $mb = 0
      if (Test-Path -LiteralPath $zip) { $mb = [math]::Round((Get-Item -LiteralPath $zip).Length / 1MB) }
      Set-Status $status "מורידים Node.js $ver (כ-30MB)… $mb MB"
      Start-Sleep -Milliseconds 200
    }
    if ($task.IsFaulted -or $task.IsCanceled) { throw 'ההורדה נכשלה' }
    Set-Status $status 'בודקים את הקובץ…'
    $sums = $wc.DownloadString("$base/SHASUMS256.txt")
    $line = ($sums -split "`n") | Where-Object { $_.Trim().EndsWith("$name.zip") } | Select-Object -First 1
    if (-not $line) { throw 'לא נמצא סכום ביקורת לקובץ' }
    $want = ($line.Trim() -split '\s+')[0]
    $got = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
    if ($got -ne $want) { throw 'סכום הביקורת של הקובץ לא תואם' }
    Set-Status $status 'פותחים את הקובץ… (עוד חצי דקה)'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $tmp = Join-Path $rt 'unpack'
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
    [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
    $dest = Join-Path $rt 'node'
    if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
    Move-Item -LiteralPath (Join-Path $tmp $name) -Destination $dest
    Remove-Item -LiteralPath $tmp -Recurse -Force
    $exe = Join-Path $dest 'node.exe'
    if ((Get-NodeMajor $exe) -lt $script:NodeMin) { throw 'Node.js שהורד לא רץ במחשב הזה' }
    return $exe
  } finally {
    if ($zip -and (Test-Path -LiteralPath $zip)) { Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue }
    Close-Status $status
  }
}

# מוצא Node, ואם אין: מציע להוריד אותו אוטומטית. מחזיר נתיב או $null (אחרי שהוסבר למשתמש מה לעשות)
function Get-NodeOrOffer {
  $node = Find-Node
  if ($node) { return $node }
  $ask = "כדי להריץ את המשחק דרוש Node.js (רכיב חינמי), והוא לא מותקן במחשב.`n`nלהוריד אותו עכשיו אוטומטית? (כ-30MB, לתיקיית המשחק בלבד, בלי התקנה ובלי הרשאות מנהל)"
  if ((Show-Msg $ask 'YesNo' 'Question') -eq 'Yes') {
    try {
      return Install-PortableNode
    } catch {
      Show-Msg "ההורדה האוטומטית לא הצליחה:`n$($_.Exception.Message)`n`nבדקו את החיבור לאינטרנט ונסו שוב, או התקינו Node.js ידנית (הסבר בחלון הבא)." 'OK' 'Warning' | Out-Null
    }
  }
  Show-Msg "התקנה ידנית של Node.js:`n1. נכנסים לאתר nodejs.org ומורידים את גרסת LTS.`n2. מתקינים (הבא, הבא, סיום).`n3. מפעילים שוב את ליל חקירה.`n`nהאתר ייפתח עכשיו בדפדפן." 'OK' 'Information' | Out-Null
  try { Start-Process 'https://nodejs.org/' } catch { }
  return $null
}

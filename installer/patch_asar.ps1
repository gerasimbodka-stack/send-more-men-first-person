param(
  [string]$GameDir = "",
  [switch]$Uninstall,
  [switch]$FirstPersonHooksOnly
)

$ErrorActionPreference = "Stop"

if ($Uninstall -and $FirstPersonHooksOnly) { throw "Choose one installer mode." }
if (-not $Uninstall) { . (Join-Path $PSScriptRoot "first_person_hooks.ps1") }

function Find-GameDir {
  param([string]$Hint)
  if ($Hint -and (Test-Path (Join-Path $Hint "resources\app.asar"))) {
    return (Resolve-Path $Hint).Path
  }

  $steamRoots = New-Object System.Collections.Generic.List[string]
  try {
    $reg = Get-ItemProperty -Path "HKCU:\Software\Valve\Steam" -ErrorAction SilentlyContinue
    if ($reg -and $reg.SteamPath) { $steamRoots.Add(($reg.SteamPath -replace '/', '\')) }
  } catch {}
  foreach ($p in @("C:\Program Files (x86)\Steam", "C:\Program Files\Steam", "D:\Steam", "E:\Steam", "F:\Steam", "D:\SteamLibrary", "E:\SteamLibrary")) {
    if ((Test-Path $p) -and -not $steamRoots.Contains($p)) { $steamRoots.Add($p) }
  }

  $libs = New-Object System.Collections.Generic.List[string]
  foreach ($root in $steamRoots) {
    if (-not $libs.Contains($root)) { $libs.Add($root) }
    $vdf = Join-Path $root "steamapps\libraryfolders.vdf"
    if (Test-Path $vdf) {
      $lines = Get-Content $vdf -ErrorAction SilentlyContinue
      foreach ($line in $lines) {
        if ($line -match '"path"\s+"([^"]+)"') {
          $lp = $matches[1] -replace '\\\\', '\'
          if ((Test-Path $lp) -and -not $libs.Contains($lp)) { $libs.Add($lp) }
        }
      }
    }
  }

  foreach ($lib in $libs) {
    $cand = Join-Path $lib "steamapps\common\SEND MORE MEN"
    if (Test-Path (Join-Path $cand "resources\app.asar")) {
      return $cand
    }
  }
  return $null
}

$resolvedGame = Find-GameDir -Hint $GameDir
if (-not $resolvedGame) {
  $inputDir = Read-Host "Could not auto-detect SEND MORE MEN. Paste full game folder path"
  $resolvedGame = Find-GameDir -Hint $inputDir.Trim('"')
}
if (-not $resolvedGame) {
  Write-Host "[ERROR] Could not find resources\app.asar in the specified folder." -ForegroundColor Red
  exit 1
}

$targetExe = Join-Path $resolvedGame "SendMoreMen.exe"
$running = Get-Process -Name "SendMoreMen" -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $targetExe }
if ($running) {
  Write-Host "[ERROR] SendMoreMen.exe is currently running! Please close the game first." -ForegroundColor Red
  exit 1
}

Write-Host "Found game at: $resolvedGame" -ForegroundColor Cyan
$resDir = Join-Path $resolvedGame "resources"
$asarPath = Join-Path $resDir "app.asar"
$bakPath = Join-Path $resDir "app.asar.bak"
$modsDst = Join-Path $resolvedGame "mods"
$repoRoot = Split-Path -Parent $PSScriptRoot
$modsSrc = Join-Path $repoRoot "mods"

if ($Uninstall) {
  if (Test-Path $bakPath) {
    Copy-Item $bakPath $asarPath -Force
    Write-Host "[OK] Restored original vanilla app.asar from app.asar.bak." -ForegroundColor Green
  } else {
    Write-Host "[WARN] app.asar.bak not found. In Steam: Properties -> Installed Files -> Verify integrity of game files." -ForegroundColor Yellow
  }
  if (Test-Path $modsDst) {
    Remove-Item $modsDst -Recurse -Force
    Write-Host "[OK] Removed mods/ folder." -ForegroundColor Green
  }
  exit 0
}

# Create untouched backup once during a full installation.
if ($FirstPersonHooksOnly) {
  $backup = "$asarPath.before-fps"
  if (-not (Test-Path $backup)) { Copy-Item $asarPath $backup -ErrorAction Stop }
} else {
  $installed = [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($asarPath))
  if ($installed.Contains('cloneWars.registerArmies(')) {
    throw 'The Clone Wars mod is installed. Run its uninstall_mod.bat first, then install this mod.'
  }
  if (-not (Test-Path $bakPath)) {
    Write-Host "Creating original backup: app.asar.bak..."
    Copy-Item $asarPath $bakPath -Force
  } elseif (-not $installed.Contains('window.__smmMod={')) {
    # the game was updated or verified since the last install: keep its new archive, not the old one
    Write-Host "Detected fresh/updated vanilla app.asar - refreshing app.asar.bak..." -ForegroundColor Yellow
    Copy-Item $asarPath $bakPath -Force
  } else {
    Write-Host "Using existing original backup: app.asar.bak"
  }
}

function Get-Sha256Hex {
  param([byte[]]$Bytes, [int]$Offset, [int]$Count)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $hash = $sha.ComputeHash($Bytes, $Offset, $Count)
    return ([System.BitConverter]::ToString($hash)).Replace("-", "").ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
}

function Get-AsarIntegrity {
  param([byte[]]$Bytes)
  $blockSize = 4194304
  $fullHash = Get-Sha256Hex -Bytes $Bytes -Offset 0 -Count $Bytes.Length
  $blocks = New-Object System.Collections.Generic.List[string]
  if ($Bytes.Length -eq 0) {
    $blocks.Add($fullHash)
  } else {
    for ($i = 0; $i -lt $Bytes.Length; $i += $blockSize) {
      $len = [Math]::Min($blockSize, $Bytes.Length - $i)
      $blocks.Add((Get-Sha256Hex -Bytes $Bytes -Offset $i -Count $len))
    }
  }
  $blocksArr = [string[]]$blocks.ToArray()
  $d = New-Object 'System.Collections.Generic.Dictionary[string,object]'
  $d["algorithm"] = "SHA256"
  $d["hash"] = $fullHash
  $d["blockSize"] = $blockSize
  $d["blocks"] = $blocksArr
  return ,$d
}

function Add-FirstPersonPermission {
  param([string]$Text)
  if ($Text.Contains('/* smm-fps-pointer-lock */')) { return $Text }
  if ($Text.Contains('gamePermissionHandler')) { return $Text }  # game 1.11.11+ grants pointer lock to its own page
  $target = 'session.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false));'
  if (-not $Text.Contains($target)) { throw "Could not locate Electron permission handler." }
  $page = "g.page.loadURL('app://game/index.html');"
  $contents = 'g.page'
  if (!$Text.Contains($page)) {
    $page = "win.loadURL('app://game/index.html');"
    $contents = 'win.webContents'
  }
  if (!$Text.Contains('let mainWin = null;') -or !$Text.Contains($page)) {
    throw "Could not locate the game WebContents."
  }
  $Text = $Text.Replace('let mainWin = null;', "let mainWin = null;`nlet fpsGamePage = null;")
  $Text = $Text.Replace($page, "fpsGamePage = $contents;`n  $page")
  $permission = @'
/* smm-fps-pointer-lock */
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const allowed = permission === 'pointerLock' && contents === fpsGamePage &&
      details?.isMainFrame === true &&
      /^app:\/\/game\/index\.html(?:[?#]|$)/.test(details.requestingUrl || '');
    callback(allowed);
  });
'@
  return $Text.Replace($target, $permission)
}

function Patch-MainJs {
  param([string]$Text)
  $targetMime = "  '.jpg': 'image/jpeg',`n};"
  $replMime = "  '.jpg': 'image/jpeg',`n  '.css': 'text/css; charset=utf-8',`n  '.json': 'application/json; charset=utf-8',`n  '.png': 'image/png',`n};`nconst MODS_DIR = path.join(path.dirname(process.execPath), 'mods');"
  if (-not $Text.Contains($targetMime)) { throw "Could not locate MIME block in main.js" }
  $Text = $Text.Replace($targetMime, $replMime)

  $targetProto = "  protocol.handle('app', req => {`n    const u = new URL(req.url),"
  $replProto = "  protocol.handle('app', req => {`n    const u = new URL(req.url);`n    if (u.host === 'game' && u.pathname.startsWith('/mods/')) {`n      const rel = decodeURIComponent(u.pathname.slice('/mods/'.length));`n      const mf = path.normalize(path.join(MODS_DIR, rel));`n      if (!mf.startsWith(MODS_DIR + path.sep) || !fs.existsSync(mf) || !fs.statSync(mf).isFile())`n        return new Response('mod file not found', { status: 404 });`n      const body = fs.readFileSync(mf);`n      return new Response(body, { headers: { 'content-type': MIME[path.extname(mf).toLowerCase()] || 'application/octet-stream', 'content-length': String(body.length) } });`n    }`n    const"
  if (-not $Text.Contains($targetProto)) { throw "Could not locate protocol.handle('app') in main.js" }
  $Text = $Text.Replace($targetProto, $replProto)
  return $Text
}

function Patch-IndexHtml {
  param([string]$Text)
  # The game renames its internals in every update, so each spot is found by its shape, not by name
  function Find-One([string]$Source, [string]$Pattern, [string]$Label) {
    $m = [regex]::Match($Source, $Pattern)
    if (-not $m.Success) { throw "The game was updated and this mod version does not fit it yet ($Label). Wait for a mod update." }
    return $m
  }

  $mJit = Find-One $Text '\}finally\{(?=[A-Za-z0-9_$]+\(\),[A-Za-z0-9_$]+\.on&&\()' 'simulation step'
  # only this one spot: the match is just '}finally{', which a plain Replace would hit everywhere
  $Text = $Text.Insert($mJit.Index + $mJit.Length, 'window.__smmOnStep&&window.__smmOnStep(e);')

  $endTarget = (Find-One $Text 'window\.__dbg\.knobs=\{grade:[^}]+\};' 'debug knobs').Value
  $sBb = (Find-One $Text 'const [A-Za-z0-9_$]+=([A-Za-z0-9_$]+)\.prototype\.draw;\1\.prototype\.draw=function\(\)\{const e=this\.hFall' 'unit class').Groups[1].Value
  $sGt = (Find-One $Text '([A-Za-z0-9_$]+)=\{bow:\{proj:"arrow"' 'weapon table').Groups[1].Value
  $sMd = (Find-One $Text 'e\.y=Math\.max\(e\.y,([A-Za-z0-9_$]+)\(e\.x,e\.z\)\)' 'terrain height').Groups[1].Value
  $bridge = $endTarget + "window.__smmMod={get Bb(){return $sBb},get Gt(){return $sGt},get md(){return $sMd}};" +
    "import('app://game/mods/loader.js').catch(err=>console.error('[SMM-ModLoader]',err));"
  $Text = $Text.Replace($endTarget, $bridge)

  # Fix vanilla Custom Battle bug where "off" (AI commands both sides) wasn't restored
  $Text = $Text.Replace('if(["A","B","both"].includes(e))return e', 'if(["A","B","both","off"].includes(e))return e')
  # Lift vanilla 1,000-man army size cap to 10,000 per side
  $Text = [regex]::Replace($Text, '(new URLSearchParams\([A-Za-z0-9_$]+\),[A-Za-z0-9_$]+)=1e3', '${1}=1e4')

  # First-Person camera override hook
  $mCam = Find-One $Text '([A-Za-z0-9_$]+)\.lookAt\(([A-Za-z0-9_$]+)\.tx,\2\.ty,\2\.tz\),\1\.updateMatrixWorld\(\),' 'camera update'
  if (-not $Text.Contains("__smmCamOverride")) {
    $cam = $mCam.Groups[1].Value
    $Text = $Text.Replace($mCam.Value, $mCam.Value + "(window.__smmCamOverride&&window.__smmCamOverride($cam,e)),")
  }
  return (Add-FirstPersonHooks -Text $Text)
}

$inputAsar = if ($FirstPersonHooksOnly) { $asarPath } else { $bakPath }
Write-Host "Patching app.asar from $inputAsar..."
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$tmpAsar = "$asarPath.tmp"

$fsIn = [System.IO.File]::OpenRead($inputAsar)
try {
  $br = New-Object System.IO.BinaryReader($fsIn)
  $p1Size = $br.ReadUInt32()
  $hdrSize = $br.ReadUInt32()
  $p2Size = $br.ReadUInt32()
  $jsonLen = $br.ReadUInt32()
  $hdrBytes = $br.ReadBytes([int]$jsonLen)
  $dataOffset = [int64](8 + $hdrSize)
  $hdrJson = $utf8NoBom.GetString($hdrBytes)

  Add-Type -AssemblyName System.Web.Extensions
  $jsSer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
  $jsSer.MaxJsonLength = 67108864
  $header = $jsSer.DeserializeObject($hdrJson)

  $chunks = New-Object System.Collections.Generic.List[byte[]]
  $script:curOffset = [int64]0

  function Rebuild-Node {
    param($Node, [string]$RelPath)
    $outFiles = New-Object 'System.Collections.Generic.Dictionary[string,object]'
    foreach ($key in $Node["files"].Keys) {
      $entry = $Node["files"][$key]
      $childRel = if ($RelPath) { "$RelPath/$key" } else { $key }
      if ($entry.ContainsKey("files")) {
        $outFiles[$key] = Rebuild-Node -Node $entry -RelPath $childRel
      } elseif ($entry.ContainsKey("unpacked") -and $entry["unpacked"]) {
        $outFiles[$key] = $entry
      } else {
        $origOff = [int64]$entry["offset"]
        $origSize = [int]$entry["size"]
        $fsIn.Position = $dataOffset + $origOff
        $raw = $br.ReadBytes($origSize)

        if ($childRel -eq "main.js") {
          $main = $utf8NoBom.GetString($raw) -replace "`r`n?", "`n"
          if (!$FirstPersonHooksOnly -or !$main.Contains("const MODS_DIR")) {
            $main = Patch-MainJs -Text $main
          }
          $raw = $utf8NoBom.GetBytes((Add-FirstPersonPermission -Text $main))
          $integ = Get-AsarIntegrity -Bytes $raw
        } elseif ($childRel -eq "app/index.html") {
          $renderer = $utf8NoBom.GetString($raw) -replace "`r`n?", "`n"
          if ($FirstPersonHooksOnly -and $renderer.Contains("window.__smmMod={") -and $renderer.Contains("window.__smmCamOverride")) {
            $patched = Add-FirstPersonHooks -Text $renderer
          } else {
            $patched = Patch-IndexHtml -Text $renderer
          }
          $raw = $utf8NoBom.GetBytes($patched)
          $integ = Get-AsarIntegrity -Bytes $raw
        } else {
          $integ = $entry["integrity"]
        }

        $chunks.Add($raw)
        $newEntry = New-Object 'System.Collections.Generic.Dictionary[string,object]'
        $newEntry["size"] = $raw.Length
        $newEntry["offset"] = [string]$script:curOffset
        $newEntry["integrity"] = $integ
        $outFiles[$key] = $newEntry
        $script:curOffset += $raw.Length
      }
    }
    $res = New-Object 'System.Collections.Generic.Dictionary[string,object]'
    $res["files"] = $outFiles
    return ,$res
  }

  $newHeader = Rebuild-Node -Node $header -RelPath ""
  $newJsonStr = ConvertTo-Json -InputObject $newHeader -Depth 100 -Compress
  $newJsonBytes = $utf8NoBom.GetBytes($newJsonStr)
  $jLen = $newJsonBytes.Length
  $paddedLen = ($jLen + 3) -band (-bnot 3)
  $padCount = $paddedLen - $jLen

  $fsOut = [System.IO.File]::Create($tmpAsar)
  try {
    $bw = New-Object System.IO.BinaryWriter($fsOut)
    $bw.Write([uint32]4)
    $bw.Write([uint32](4 + 4 + $paddedLen))
    $bw.Write([uint32](4 + $paddedLen))
    $bw.Write([uint32]$jLen)
    $bw.Write($newJsonBytes)
    if ($padCount -gt 0) {
      $bw.Write((New-Object byte[] $padCount))
    }
    foreach ($c in $chunks) {
      $bw.Write($c)
    }
    $bw.Flush()
  } finally {
    $fsOut.Dispose()
  }
} finally {
  $fsIn.Dispose()
}

Move-Item $tmpAsar $asarPath -Force
Write-Host "[OK] Patched app.asar successfully!" -ForegroundColor Green

if ($FirstPersonHooksOnly) { exit 0 }

if (Test-Path $modsDst) { Remove-Item $modsDst -Recurse -Force }
Copy-Item $modsSrc $modsDst -Recurse -Force
Write-Host "[OK] Installed mods/ to $modsDst" -ForegroundColor Green
Write-Host "Done! Launch SEND MORE MEN from Steam. In battle, put the cursor on one of your men and press F, then left-click to aim. [V] cycles cameras." -ForegroundColor Cyan

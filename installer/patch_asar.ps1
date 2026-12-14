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
  if ($installed.Contains('cloneWars.registerArmies(xt,Ft')) {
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
  $jitTarget = "}finally{ga(),wLe.on&&("
  $jitRepl = "}finally{window.__smmOnStep&&window.__smmOnStep(e);ga(),wLe.on&&("
  $latest = $Text.Contains('window.__dbg.knobs={grade:HS,lod:gbe,grass:e=>vbe=e,fit:e5};')
  if ($latest) {
    $jitTarget = '}finally{ga(),mke.on&&('
    $jitRepl = '}finally{window.__smmOnStep&&window.__smmOnStep(e);ga(),mke.on&&('
  }
  $currentEnd = 'window.__dbg.knobs={grade:US,lod:TLe,grass:e=>CLe=e,fit:I5};'
  $current = $Text.Contains($currentEnd)
  if ($current) {
    $jitTarget = '}finally{Ha(),hCe.on&&('
    $jitRepl = '}finally{window.__smmOnStep&&window.__smmOnStep(e);Ha(),hCe.on&&('
  }
  $v1113End = 'window.__dbg.knobs={grade:Uu,lod:xLe,grass:e=>_Le=e,fit:I5};'
  $v1113 = $Text.Contains($v1113End)
  if ($v1113) {
    $jitTarget = '}finally{Ha(),yCe.on&&('
    $jitRepl = '}finally{window.__smmOnStep&&window.__smmOnStep(e);Ha(),yCe.on&&('
  }
  if ($Text.IndexOf($jitTarget, [StringComparison]::Ordinal) -lt 0 -or
      $Text.IndexOf($jitTarget, [StringComparison]::Ordinal) -ne $Text.LastIndexOf($jitTarget, [StringComparison]::Ordinal)) {
    throw 'Unsupported SEND MORE MEN build: expected one simulation hook in app/index.html. Check GitHub for a compatibility update.'
  }
  $Text = $Text.Replace($jitTarget, $jitRepl)

  $endTarget = "window.__dbg.knobs={grade:mS,lod:PDe,grass:e=>ebe=e,fit:v3};"
  if ($latest) { $endTarget = 'window.__dbg.knobs={grade:HS,lod:gbe,grass:e=>vbe=e,fit:e5};' }
  if ($current) { $endTarget = $currentEnd }
  if ($v1113) { $endTarget = $v1113End }
  if (-not $Text.Contains($endTarget)) { throw "Could not locate window.__dbg.knobs in app/index.html" }
  $bridge = "window.__dbg.knobs={grade:mS,lod:PDe,grass:e=>ebe=e,fit:v3};" +
    "window.__smmMod={" +
    "get Bb(){return Bb},get wt(){return wt},get Pt(){return Pt},get Gt(){return Gt},get Jt(){return Jt}," +
    "get ub(){return ub},get Sb(){return Sb},get bX(){return bX},get qX(){return qX},get She(){return She}," +
    "get Uc(){return Uc},get Kb(){return Kb},get Ba(){return Ba},get Mbe(){return Mbe}," +
    "get wbe(){return wbe},get ybe(){return ybe},get Gbe(){return Gbe},get QRe(){return QRe}," +
    "get M3(){return M3},get D3(){return D3},get ML(){return ML},get BL(){return BL}," +
    "get sx(){return sx},get tx(){return tx},get eS(){return eS},get rS(){return rS},get MO(){return MO}," +
    "get tS(){return tS},get sS(){return sS},get sL(){return sL},get SL(){return SL}," +
    "get jn(){return jn},get Jn(){return Jn},get Ra(){return Ra},get qn(){return qn}," +
    "get md(){return md},get Hb(){return Hb},get rk(){return rk},get dk(){return dk}," +
    "get sv(){return sv},get wv(){return wv},get yv(){return yv},get Bv(){return Bv}," +
    "get yC(){return yC},get wC(){return wC},get fU(){return fU},get A_(){return A_}," +
    "get CX(){return CX},get r_(){return r_},get xhe(){return xhe},get Fhe(){return Fhe}," +
    "get lee(){return lee},get yhe(){return yhe},get phe(){return phe},get Vhe(){return Vhe}," +
    "get Dx(){return Dx},get Sx(){return Sx},get Jx(){return Jx},get px(){return px}," +
    "get I(){return I},get uhe(){return uhe},get vhe(){return vhe},get Whe(){return Whe}," +
    "get zU(){return zU},get xC(){return xC},get aU(){return aU},get oU(){return oU}," +
    "get YC(){return YC},get KC(){return KC},get jC(){return jC},get VC(){return VC}," +
    "get Ibe(){return Ibe},get Np(){return Np},get mp(){return mp},get SQ(){return SQ}," +
    "get uQ(){return uQ},get ka(){return ka},get Ed(){return Ed},get cd(){return cd}," +
    "get Fn(){return Fn},get Wn(){return Wn},get mc(){return mc}" +
    "};" +
    "import('app://game/mods/loader.js').catch(err=>console.error('[SMM-ModLoader]',err));"
  if ($latest) {
    $bridge = $endTarget + 'window.__smmMod={' +
      'get Bb(){return Pb},get wt(){return wt},get Pt(){return Pt},get Gt(){return Gt},get Jt(){return Jt},' +
      'get ub(){return Nb},get Sb(){return Ib},get bX(){return GX},get qX(){return s$},get She(){return xhe},' +
      'get Uc(){return yc},get Kb(){return Zb},get Ba(){return Ba},get Mbe(){return dLe},get wbe(){return mLe},' +
      'get ybe(){return NLe},get Gbe(){return HLe},get QRe(){return gSe},get M3(){return F3},get D3(){return W3},' +
      'get ML(){return kL},get BL(){return PL},get sx(){return Rx},get tx(){return Ex},get eS(){return nS},' +
      'get rS(){return ES},get MO(){return LO},get tS(){return aS},get sS(){return lS},get sL(){return EL},' +
      'get SL(){return IL},get jn(){return jn},get Jn(){return Jn},get Ra(){return Ra},get qn(){return qn},' +
      'get md(){return Hd},get Hb(){return Lb},get rk(){return rk},get dk(){return uk},get sv(){return Rv},' +
      'get wv(){return wv},get yv(){return Yv},get Bv(){return Bv},get yC(){return VC},get wC(){return wC},' +
      'get fU(){return UU},get A_(){return d_},get CX(){return vX},get r_(){return O_},get xhe(){return rde},' +
      'get Fhe(){return Ede},get lee(){return fee},get yhe(){return ede},get phe(){return Fhe},get Vhe(){return dde},' +
      'get Dx(){return xx},get Sx(){return Hx},get Jx(){return AP},get px(){return px},get I(){return I},' +
      'get uhe(){return Phe},get vhe(){return hde},get Whe(){return cde},get zU(){return zU},get xC(){return xC},' +
      'get aU(){return aU},get oU(){return oU},get YC(){return XC},get KC(){return $C},get jC(){return jC},' +
      'get VC(){return VC},get Ibe(){return rLe},get Np(){return gp},get mp(){return Hp},get SQ(){return MQ},' +
      'get uQ(){return DQ},get ka(){return ka},get Ed(){return dd},get cd(){return Td},get Fn(){return Fn},' +
      'get Wn(){return Wn},get mc(){return mc}};' +
      "import('app://game/mods/loader.js').catch(err=>console.error('[SMM-ModLoader]',err));"
  }
  if ($current) {
    $bridge = $endTarget + 'window.__smmMod={' +
      'get Bb(){return Kb},get wt(){return xt},get Pt(){return Gt},get Gt(){return Ft},get Jt(){return Zt},' +
      'get ub(){return bb},get Sb(){return Db},get bX(){return A$},get qX(){return g$},get She(){return tde},' +
      'get Uc(){return Gc},get Kb(){return sL},get Ba(){return ya},get Mbe(){return nke},get wbe(){return hke},' +
      'get ybe(){return cke},get Gbe(){return Rke},get QRe(){return Tue},get M3(){return o5},get D3(){return s5},' +
      'get ML(){return VL},get BL(){return QL},get sx(){return Ux},get tx(){return Dx},get eS(){return ES},' +
      'get rS(){return uS},get MO(){return xO},get tS(){return cS},get sS(){return SS},get sL(){return mL},' +
      'get SL(){return UL},get jn(){return zn},get Jn(){return Zn},get Ra(){return Sa},get qn(){return Xn},' +
      'get md(){return Ld},get Hb(){return xb},get rk(){return pk},get dk(){return Lk},get sv(){return Bv},' +
      'get wv(){return _v},get yv(){return rV},get Bv(){return Xv},get yC(){return eU},get wC(){return JC},' +
      'get fU(){return QU},get A_(){return C_},get CX(){return o$},get r_(){return x_},get xhe(){return Dde},' +
      'get Fhe(){return kde},get lee(){return Yee},get yhe(){return pde},get phe(){return ade},get Vhe(){return Bde},' +
      'get Dx(){return _x},get Sx(){return Vx},get Jx(){return pP},get px(){return xx},get I(){return I},' +
      'get uhe(){return Ade},get vhe(){return Ude},get Whe(){return Cde},get zU(){return lB},get xC(){return ZC},' +
      'get aU(){return SU},get oU(){return uU},get YC(){return lU},get KC(){return EU},get jC(){return nU},' +
      'get VC(){return eU},get Ibe(){return XLe},get Np(){return Cp},get mp(){return Up},get SQ(){return KQ},' +
      'get uQ(){return jQ},get ka(){return Ca},get Ed(){return ud},get cd(){return Od},get Fn(){return Wn},' +
      'get Wn(){return vn},get mc(){return Mc}};' +
      "import('app://game/mods/loader.js').catch(err=>console.error('[SMM-ModLoader]',err));"
  }
  if ($v1113) {
    $bridge = $endTarget + 'window.__smmMod={' +
      'get Bb(){return Kb},get wt(){return xt},get Pt(){return Gt},get Gt(){return Ft},get Jt(){return Zt},' +
      'get ub(){return bb},get Sb(){return Db},get bX(){return A$},get qX(){return g$},get She(){return ide},' +
      'get Uc(){return Gc},get Kb(){return sL},get Ba(){return ya},get Mbe(){return Hke},get wbe(){return yke},' +
      'get ybe(){return Bke},get Gbe(){return Pke},get QRe(){return mSe},get M3(){return o5},get D3(){return s5},' +
      'get ML(){return VL},get BL(){return QL},get sx(){return Ux},get tx(){return Dx},get eS(){return Eu},' +
      'get rS(){return Su},get MO(){return xO},get tS(){return cu},get sS(){return uu},get sL(){return mL},' +
      'get SL(){return UL},get jn(){return zn},get Jn(){return Zn},get Ra(){return ua},get qn(){return Xn},' +
      'get md(){return Ld},get Hb(){return xb},get rk(){return pk},get dk(){return Lk},get sv(){return Bv},' +
      'get wv(){return _v},get yv(){return rV},get Bv(){return Xv},get yC(){return eU},get wC(){return JC},' +
      'get fU(){return QU},get A_(){return C_},get CX(){return o$},get r_(){return x_},get xhe(){return yde},' +
      'get Fhe(){return Pde},get lee(){return zee},get yhe(){return Mde},get phe(){return cde},get Vhe(){return Wde},' +
      'get Dx(){return _x},get Sx(){return Vx},get Jx(){return pP},get px(){return xx},get I(){return I},' +
      'get uhe(){return lde},get vhe(){return Fde},get Whe(){return Gde},get zU(){return lB},get xC(){return ZC},' +
      'get aU(){return uU},get oU(){return SU},get YC(){return lU},get KC(){return EU},get jC(){return nU},' +
      'get VC(){return eU},get Ibe(){return pke},get Np(){return Cp},get mp(){return Up},get SQ(){return KQ},' +
      'get uQ(){return jQ},get ka(){return Ca},get Ed(){return Sd},get cd(){return Od},get Fn(){return Wn},' +
      'get Wn(){return vn},get mc(){return Mc}};' +
      "import('app://game/mods/loader.js').catch(err=>console.error('[SMM-ModLoader]',err));"
  }
  $Text = $Text.Replace($endTarget, $bridge)

  # Fix vanilla Custom Battle bug where "off" (AI commands both sides) wasn't restored
  $cmdTarget = 'if(["A","B","both"].includes(e))return e'
  $cmdRepl = 'if(["A","B","both","off"].includes(e))return e'
  if ($Text.Contains($cmdTarget)) {
    $Text = $Text.Replace($cmdTarget, $cmdRepl)
  }
  # Lift vanilla 1,000-man army size cap to 10,000 per side
  if ($current -or $v1113) {
    $Text = $Text.Replace('new URLSearchParams(Ea),h$=1e3', 'new URLSearchParams(Ea),h$=1e4')
  } elseif ($latest) {
    if ($Text.Contains("ZX=1e3")) {
      $Text = $Text.Replace("ZX=1e3", "ZX=1e4")
    }
  } else {
    if ($Text.Contains("GX=1e3")) {
      $Text = $Text.Replace("GX=1e3", "GX=1e4")
    }
  }
  # Optional true First-Person camera override hook
  $camTarget = "fT.lookAt(jg.tx,jg.ty,jg.tz),fT.updateMatrixWorld(),"
  $camRepl = "fT.lookAt(jg.tx,jg.ty,jg.tz),fT.updateMatrixWorld(),(window.__smmCamOverride&&window.__smmCamOverride(fT,e)),"
  if ($latest) {
    $camTarget = 'MT.lookAt(Zg.tx,Zg.ty,Zg.tz),MT.updateMatrixWorld(),'
    $camRepl = 'MT.lookAt(Zg.tx,Zg.ty,Zg.tz),MT.updateMatrixWorld(),(window.__smmCamOverride&&window.__smmCamOverride(MT,e)),'
  }
  if ($current -or $v1113) {
    $camTarget = 'BT.lookAt(tH.tx,tH.ty,tH.tz),BT.updateMatrixWorld(),'
    $camRepl = $camTarget + '(window.__smmCamOverride&&window.__smmCamOverride(BT,e)),'
  }
  if (-not $Text.Contains($camTarget)) { throw "Could not locate game camera update." }
  if ($Text.Contains($camTarget) -and -not $Text.Contains("__smmCamOverride")) {
    $Text = $Text.Replace($camTarget, $camRepl)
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
Write-Host "Done! Launch SEND MORE MEN from Steam. Press MAN VIEW in battle, click to lock mouse, and press [V] to cycle camera modes." -ForegroundColor Cyan

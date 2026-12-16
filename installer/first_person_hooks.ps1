function Find-Near {
  param([string]$Text, [string]$Anchor, [int]$Pre, [int]$Post, [string]$Pattern, [string]$Label)
  $pos = 0
  while ($true) {
    $idx = $Text.IndexOf($Anchor, $pos)
    if ($idx -lt 0) { break }
    $s = [Math]::Max(0, $idx - $Pre)
    $l = [Math]::Min($Pre + $Anchor.Length + $Post, $Text.Length - $s)
    $m = [regex]::Match($Text.Substring($s, $l), $Pattern)
    if ($m.Success) { return $m }
    $pos = $idx + $Anchor.Length
  }
  throw "FPS hooks: could not locate $Label"
}

function Add-FirstPersonHooks {
  param([string]$Text)

  if ($Text.Contains("/* smm-fps-hooks */")) {
    return $Text
  }

  $mDraw  = Find-Near $Text '=function(){const e=this.hFall' 60 30 'const [A-Za-z0-9_$]+=([A-Za-z0-9_$]+)\.prototype\.draw;\1\.prototype\.draw=function\(\)\{const e=this\.hFall' 'unit draw prototype'
  $mUnit  = Find-Near $Text '.pcU:' 40 15 '([A-Za-z0-9_$]+)=\(\)=>([A-Za-z0-9_$]+)\.on\?\2\.pcU:' 'fpsUnit getter'
  $mCtrl  = Find-Near $Text '[0].u===e?' 45 15 'const ([A-Za-z0-9_$]+)=e=>e\?[A-Za-z0-9_$]+\[0\]\.u===e\?' 'fpsControl helper'
  $mClear = Find-Near $Text '.keys.clear()' 50 10 'function ([A-Za-z0-9_$]+)\(\)\{[A-Za-z0-9_$]+\.keys\.clear\(\)' 'fpsClear helper'
  $mCmd   = Find-Near $Text '.ar]),' 35 45 '\(\[([A-Za-z0-9_$]+),([A-Za-z0-9_$]+)\]=\[([A-Za-z0-9_$]+)\.ah,\3\.ar\]\),\3\.ah=\1,\3\.ar=\2\}(\)?)\(([A-Za-z0-9_$]+)\),' 'command update'
  $mBits  = Find-Near $Text '.latch|=' 30 30 '([A-Za-z0-9_$]+)\.latch\|=([A-Za-z0-9_$]+)\.STRIKE' 'input bits object'
  $mRng   = Find-Near $Text ']=function(e' 40 30 'function ([A-Za-z0-9_$]+)\(e(?:,t)?\)\{let\[[A-Za-z0-9_$]+,[A-Za-z0-9_$]+,[A-Za-z0-9_$]+\]=function\(e(?:,t)?\)\{' 'rangedTarget helper'

  $unitCls    = $mDraw.Groups[1].Value
  $fpsUnitFn  = $mUnit.Groups[1].Value
  $netObj     = $mUnit.Groups[2].Value
  $fpsCtrlFn  = $mCtrl.Groups[1].Value
  $fpsClearFn = $mClear.Groups[1].Value
  $inpObj     = $mCmd.Groups[3].Value
  $cmdG       = $mCmd.Groups[1].Value
  $cmdH       = $mCmd.Groups[2].Value
  $cmdClose   = $mCmd.Groups[4].Value
  $cmdArg     = $mCmd.Groups[5].Value
  $bitsObj    = $mBits.Groups[2].Value

  $mInpFn = Find-Near $Text "$inpObj.on&&" 40 40 "const ([A-Za-z0-9_$]+)=\(\)=>$inpObj\.on&&[A-Za-z0-9_$]+\(\)&&" 'fpsInput helper'
  $fpsInputFn = $mInpFn.Groups[1].Value

  $mAxe = Find-Near $Text "$fpsInputFn()&&!" 45 45 "function ([A-Za-z0-9_$]+)\(e\)\{if\($fpsInputFn\(\)&&![A-Za-z0-9_$]+\(e\.target\)&&\(" 'pointerdown handler'

  # the handler's body changes between game updates, so only its opening is matched
  $mMove = [regex]::Match($Text, 'addEventListener\("pointermove",e=>\{(?=(?:if\()?e\.button>=0&&e\.button<=2&&)')
  if (-not $mMove.Success) { throw "FPS hooks: could not locate pointermove handler" }

  $keyAnchor = 'addEventListener("keydown",e=>{const t=e.code;if("F1"!==t)'
  if (-not $Text.Contains($keyAnchor)) { throw "FPS hooks: could not locate keydown handler" }

  $modMarker = 'window.__smmMod={'
  if (-not $Text.Contains($modMarker)) { throw "FPS hooks: could not locate window.__smmMod={" }
  if (-not $Text.Contains('fpsUnit:()=>')) {
    $modRepl = "window.__smmMod={fpsUnit:()=>$fpsUnitFn(),fpsInput:()=>$fpsInputFn(),fpsLocal:()=>!(void 0!==$netObj&&$netObj.on),fpsControl:e=>$fpsCtrlFn(e),fpsClear:()=>$fpsClearFn(),fpsUnobstructed:()=>!0,"
    $Text = $Text.Replace($modMarker, $modRepl)
  }

  $drawOld = $mDraw.Value
  $drawNew = $drawOld -replace 'function\(\)\{', 'function(){if(this===window.__smmFpsHiddenUnit)return;'
  $Text = $Text.Replace($drawOld, $drawNew)

  $axeOld = $mAxe.Value
  $axeFn = $mAxe.Groups[1].Value
  $axeNew = "function $axeFn(e){if(window.__smmFps&&window.__smmFps.passThroughPointer&&window.__smmFps.passThroughPointer(e))return;if(window.__smmFps&&window.__smmFps.pointer&&window.__smmFps.pointer(e,$inpObj,$bitsObj))return;" + $axeOld.Substring("function $axeFn(e){".Length)
  $Text = $Text.Replace($axeOld, $axeNew)

  $moveNew = $mMove.Value + "if(window.__smmFps&&(!window.__smmFps.passThroughPointer||!window.__smmFps.passThroughPointer(e))&&window.__smmFps.move&&window.__smmFps.move(e,$inpObj,$bitsObj))return;"
  $Text = $Text.Replace($mMove.Value, $moveNew)

  $keyNew = "addEventListener(""keydown"",e=>{const t=e.code;if($inpObj.on&&window.__smmFps){if(window.__smmFps.passThroughKey&&window.__smmFps.passThroughKey(e))return;if(""Escape""===t&&window.__smmFps.escape&&window.__smmFps.escape(e))return;if(window.__smmFps.key&&window.__smmFps.key(e))return}if(""F1""!==t)"
  $Text = $Text.Replace($keyAnchor, $keyNew)

  $cmdOld = $mCmd.Value
  $cmdNew = "([$cmdG,$cmdH]=[$inpObj.ah,$inpObj.ar]),(()=>{const _f=window.__smmFps&&window.__smmFps.command&&window.__smmFps.command($cmdArg,$inpObj.k);_f&&($inpObj.k=_f[0],$cmdG=_f[1],$cmdH=_f[2])})(),$inpObj.ah=$cmdG,$inpObj.ar=$cmdH}$cmdClose($cmdArg),"
  $Text = $Text.Replace($cmdOld, $cmdNew)

  $rngOld = $mRng.Value
  $rngNew = $rngOld + 'const _fr=window.__smmFps&&window.__smmFps.rangedTarget&&window.__smmFps.rangedTarget(e);if(_fr)return _fr;'
  $Text = $Text.Replace($rngOld, $rngNew)

  $Text = $Text.Replace('window.__smmMod={', '/* smm-fps-hooks */window.__smmMod={')
  Write-Host ("[OK] Auto-detected FPS hooks: unit={0} input={1} ctrl={2} clear={3} inpObj={4} bits={5}" -f $unitCls, $fpsUnitFn, $fpsCtrlFn, $fpsClearFn, $inpObj, $bitsObj) -ForegroundColor Green
  return $Text
}

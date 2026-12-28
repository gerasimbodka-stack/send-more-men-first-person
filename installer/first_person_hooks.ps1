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
  $mCmd   = [regex]::Match($Text, '\(\[([A-Za-z0-9_$]+),([A-Za-z0-9_$]+)\]=\[([A-Za-z0-9_$]+)\.ah,\3\.ar\]\),\3\.ah=\1,\3\.ar=\2(\}(\)?)\(([A-Za-z0-9_$]+)\),|,\(\3\.draw\|\|)')
  if (-not $mCmd.Success) { throw "FPS hooks: could not locate command update" }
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

  $inpEsc = [regex]::Escape($inpObj)
  $mInpFn = Find-Near $Text "$inpObj.on&&" 40 40 "const ([A-Za-z0-9_$]+)=\(\)=>$inpEsc\.on&&[A-Za-z0-9_$]+\(\)&&" 'fpsInput helper'
  $fpsInputFn = $mInpFn.Groups[1].Value

  $mAxe = Find-Near $Text "$fpsInputFn()&&!" 45 45 "function ([A-Za-z0-9_$]+)\(e\)\{if\($fpsInputFn\(\)&&![A-Za-z0-9_$]+\(e\.target\)&&\(" 'pointerdown handler'

  # the handler's body changes between game updates, so only its opening is matched
  $mMove = [regex]::Match($Text, 'addEventListener\("pointermove",e=>\{(?:(?=(?:if\()?e\.button>=0&&e\.button<=2&&)|(?=[A-Za-z0-9_$]+\.ctrlK=!\(!e\.ctrlKey&&!e\.metaKey\);))')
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
  $cmdTail = $mCmd.Groups[4].Value
  $cmdNew = "([$cmdG,$cmdH]=[$inpObj.ah,$inpObj.ar]),(()=>{const _f=window.__smmFps&&window.__smmFps.command&&window.__smmFps.command($fpsUnitFn(),$inpObj.k);_f&&($inpObj.k=_f[0],$cmdG=_f[1],$cmdH=_f[2])})(),$inpObj.ah=$cmdG,$inpObj.ar=$cmdH$cmdTail"
  $Text = $Text.Replace($cmdOld, $cmdNew)

  $rngOld = $mRng.Value
  $rngNew = $rngOld + 'const _fr=window.__smmFps&&window.__smmFps.rangedTarget&&window.__smmFps.rangedTarget(e);if(_fr)return _fr;'
  $Text = $Text.Replace($rngOld, $rngNew)

  $Text = Add-Soldier3DHooks -Text $Text
  $Text = Add-MoveHooks -Text $Text
  $Text = Add-CombatHooks -Text $Text
  $Text = $Text.Replace('window.__smmMod={', '/* smm-fps-hooks */window.__smmMod={')
  Write-Host ("[OK] Auto-detected FPS hooks: unit={0} input={1} ctrl={2} clear={3} inpObj={4} bits={5}" -f $unitCls, $fpsUnitFn, $fpsCtrlFn, $fpsClearFn, $inpObj, $bitsObj) -ForegroundColor Green
  return $Text
}

# WASD and the left stick follow the isometric camera in the game; in first person they must follow the view.
function Add-MoveHooks {
  param([string]$Text)
  $n = '[A-Za-z0-9_$]+'
  $keys = [regex]::Match($Text, "$n\($n,`"pc\.left`"\)&&($n)--,($n)=$n\*($n)\+$n\*\1,($n)=$n\*\3\+$n\*\1,")
  $pad = [regex]::Match($Text, "\(($n)\|\|($n)\)&&\(($n)=$n\*\1-$n\*\2,($n)=$n\*\1-$n\*\2,")
  if (-not $keys.Success -or -not $pad.Success) {
    throw "FPS hooks: could not locate the movement code"
  }
  $g = $keys.Groups
  $right = $g[1].Value; $c = $g[2].Value; $fwd = $g[3].Value; $h = $g[4].Value
  $Text = $Text.Replace($keys.Value, $keys.Value + "[$c,$h]=(window.__smmMove&&window.__smmMove($fwd,$right))||[$c,$h],")
  $g = $pad.Groups
  $sx = $g[1].Value; $sy = $g[2].Value; $c = $g[3].Value; $h = $g[4].Value
  return $Text.Replace($pad.Value, $pad.Value + "[$c,$h]=(window.__smmMove&&window.__smmMove(-$sy,$sx))||[$c,$h],")
}

# Walking while striking, and the game's own recorded sounds for the player. Both optional.
function Add-CombatHooks {
  param([string]$Text)
  $n = '[A-Za-z0-9_$]+'
  $act = [regex]::Match($Text, "this\.act\.A\.missile&&($n)\(this\)&&($n)\(this\)\?($n)=($n)\(this\):")
  if ($act.Success) {
    $g = $act.Groups
    $new = "$($g[1].Value)(this)&&(this.act.A.missile&&$($g[2].Value)(this)||window.__smmMoveOn&&window.__smmMoveOn())?$($g[3].Value)=$($g[4].Value)(this):"
    $Text = $Text.Replace($act.Value, $new)
  } else {
    Write-Host "[WARN] Walking during a strike does not fit this game version yet." -ForegroundColor Yellow
  }
  $shot = [regex]::Match($Text, ",($n)\.push\(($n)\),($n)\.shots\+\+\}")
  if (-not $shot.Success) { throw "FPS hooks: could not locate projectile creation" }
  $new = ",$($shot.Groups[1].Value).push($($shot.Groups[2].Value)),$($shot.Groups[3].Value).shots++,window.__smmShot&&window.__smmShot($($shot.Groups[2].Value))}"
  $Text = $Text.Replace($shot.Value, $new)
  # bows and thrown spears: the game must hear that the player started to draw
  $draw = [regex]::Match($Text, "function ($n)\(e,t\)\{if\(t\|\|\($n\.meleeHeld=!1\),!e\|\|")
  if ($draw.Success) {
    $Text = $Text.Replace('window.__smmMod={', "window.__smmMod={draw:(u,d)=>$($draw.Groups[1].Value)(u,d),")
  } else {
    Write-Host "[WARN] Bows and thrown weapons may not work in first person." -ForegroundColor Yellow
  }
  # the packed aim is not a distance: everything but guns (grenades above all) needs a real one
  $aim = [regex]::Match($Text, "const a=t/1024\*$n,o=Math\.max\(1,\.25\*($n)\);")
  if (-not $aim.Success) { throw "FPS hooks: could not locate the aim point" }
  $rVar = $aim.Groups[1].Value
  $new = $aim.Value.Replace("o=Math.max(1,.25*$rVar)", "o=$rVar>=4096&&window.__smmAimRange?window.__smmAimRange($rVar):Math.max(1,.25*$rVar)")
  $Text = $Text.Replace($aim.Value, $new)
  $at = $Text.IndexOf('arrowfly:.08')
  $start = if ($at -gt 0) { $Text.LastIndexOf('=(()=>{let ', $at) } else { -1 }
  $name = if ($start -gt 40) { [regex]::Match($Text.Substring($start - 40, 40), "$n`$").Value } else { '' }
  if ($name) {
    $Text = $Text.Replace('window.__smmMod={', "window.__smmMod={play:(k,x,y,z,v,p)=>$name.at(k,x,y,z,v,p),")
  } else {
    Write-Host "[WARN] The game's sounds were not found. The mod stays quiet." -ForegroundColor Yellow
  }
  return $Text
}

# 3D soldiers. Optional: if a game update moves one of these spots, the mod still installs,
# the men just stay flat sprites.
function Add-Soldier3DHooks {
  param([string]$Text)
  $n = '[A-Za-z0-9_$]+'
  $patterns = @{
    sprite = "($n)\(($n),($n),($n),($n)\.uv,($n),\6,\.5,\(($n)-($n)\)/\7,0,($n),($n),($n),"
    sprite1121 = "($n)\(($n),($n),($n),($n)\.uv,($n),\.5,\(($n)-($n)\)/\7,($n),($n),($n),($n),($n)\)"
    sprite1126 = "($n)\(($n),($n),($n),($n)\.uv,($n),\.5,($n),($n),($n),($n),($n),($n)\)"
    buffers = "const $n=$n,$n=$n\(this\),$n=($n)\(($n)\),$n=\1\(($n)\),$n=\1\(($n)\);"
    head = ";($n)\(($n),($n)\.head\[0\],\3\.head\[1\],"
    shield = "\(($n)\(($n),($n)\.sh\[0\],\3\.sh\[1\],($n),($n),this\.off,"
    scene = "($n)\.background=$n\.clone\(\),\1\.fog=new"
    light = "const ($n)=new $n\.ShaderMaterial\(\{defines:\{MAXL"
  }
  $m = @{}
  foreach ($key in $patterns.Keys) {
    if ($key -eq 'sprite' -or $key -eq 'sprite1121' -or $key -eq 'sprite1126') { continue }
    $m[$key] = [regex]::Match($Text, $patterns[$key])
    if (-not $m[$key].Success) {
      Write-Host "[WARN] 3D soldiers do not fit this game version yet ($key). Installing without them." -ForegroundColor Yellow
      return $Text
    }
  }

  $mSprite = [regex]::Match($Text, $patterns.sprite)
  $mSpriteNew = [regex]::Match($Text, $patterns.sprite1121)
  $mSprite126 = [regex]::Match($Text, $patterns.sprite1126)
  if ($mSprite.Success) {
    $s = $mSprite.Groups
    $ru = $s[1].Value; $x = $s[2].Value; $y = $s[3].Value; $z = $s[4].Value; $u = $s[5].Value
    $size = $s[6].Value; $ro = $s[7].Value; $zh = $s[8].Value
    $r = $s[9].Value; $g = $s[10].Value; $b = $s[11].Value
    # the sprite gets zero width when the mod shows a 3D man in its place
    $sprite = "$ru($x,$y,$z,$u.uv,(window.__smm3d&&window.__smm3d($u,$x,$y,$z,$size,$r,$g,$b)?0:$size),$size,.5,($ro-$zh)/$ro,0,$r,$g,$b,"
    $Text = $Text.Replace($mSprite.Value, $sprite)
  } elseif ($mSpriteNew.Success) {
    $s = $mSpriteNew.Groups
    $ru = $s[1].Value; $x = $s[2].Value; $y = $s[3].Value; $z = $s[4].Value; $u = $s[5].Value
    $size = $s[6].Value; $ro = $s[7].Value; $zh = $s[8].Value
    $r = $s[10].Value; $g = $s[11].Value; $b = $s[12].Value
    # skip calling RGe when the mod shows a 3D man (avoids c/0 division in RGe)
    $sprite = "(window.__smm3d&&window.__smm3d($u,$x,$y,$z,$size,$r,$g,$b))||$($mSpriteNew.Value)"
    $Text = $Text.Replace($mSpriteNew.Value, $sprite)
  } elseif ($mSprite126.Success) {
    $s = $mSprite126.Groups
    $x = $s[2].Value; $y = $s[3].Value; $z = $s[4].Value; $u = $s[5].Value
    $size = $s[6].Value; $fracName = $s[7].Value
    $r = $s[9].Value; $g = $s[10].Value; $b = $s[11].Value
    $fEsc = [regex]::Escape($fracName)
    $mFrac = [regex]::Match($Text, "const $fEsc=\(($n)-($n)\)/\1")
    if (-not $mFrac.Success) {
      Write-Host "[WARN] 3D soldiers do not fit this game version yet (cell). Installing without them." -ForegroundColor Yellow
      return $Text
    }
    $ro = $mFrac.Groups[1].Value; $zh = $mFrac.Groups[2].Value
    $sprite = "(window.__smm3d&&window.__smm3d($u,$x,$y,$z,$size,$r,$g,$b))||$($mSprite126.Value)"
    $Text = $Text.Replace($mSprite126.Value, $sprite)
  } else {
    Write-Host "[WARN] 3D soldiers do not fit this game version yet (sprite). Installing without them." -ForegroundColor Yellow
    return $Text
  }

  $h = $m.head.Groups
  $Text = $Text.Replace($m.head.Value, ";window.__smmHead=$($h[2].Value).n,$($h[1].Value)($($h[2].Value),$($h[3].Value).head[0],$($h[3].Value).head[1],")
  $Text = $Text.Replace($m.shield.Value, "(window.__smmShield=$($m.shield.Groups[2].Value).n," + $m.shield.Value.Substring(1))

  $buf = "$($m.buffers.Groups[2].Value),$($m.buffers.Groups[3].Value),$($m.buffers.Groups[4].Value)"
  $api = "s3:{get buf(){return[$buf]},get scene(){return $($m.scene.Groups[1].Value)},get light(){return $($m.light.Groups[1].Value).uniforms.uLight.value},get cell(){return[$ro,$zh]}},"
  return $Text.Replace('window.__smmMod={', "window.__smmMod={$api")
}

function Add-FirstPersonHooks {
  param([string]$Text)

  if ($Text.Contains("/* smm-fps-hooks */")) {
    return $Text
  }

  # Detect latest build (build 27334016+)
  $latest = $Text.Contains('window.__dbg.knobs={grade:HS,lod:gbe,grass:e=>vbe=e,fit:e5};')
  if (-not $latest) {
    Write-Host "[WARN] first_person_hooks.ps1: legacy build detected; skipping latest-specific FPS hooks." -ForegroundColor Yellow
    return $Text
  }

  # 1. Expose M.fps* helpers on window.__smmMod
  $modMarker = 'window.__smmMod={'
  $modRepl = 'window.__smmMod={fpsUnit:()=>Hwe(),fpsInput:()=>Iwe(),fpsLocal:()=>!(void 0!==VPe&&VPe.on),fpsControl:e=>oBe(e),fpsClear:()=>sxe(),fpsUnobstructed:()=>!0,'
  if (-not $Text.Contains($modMarker)) { throw "FPS hooks: could not locate window.__smmMod={" }
  if (-not $Text.Contains('fpsUnit:()=>Hwe()')) {
    $Text = $Text.Replace($modMarker, $modRepl)
  }

  # 2. Hide player's own 3D sprite in FIRST-PERSON mode
  $drawTarget = 'const IDt=Pb.prototype.draw;Pb.prototype.draw=function(){'
  $drawRepl = 'const IDt=Pb.prototype.draw;Pb.prototype.draw=function(){if(this===window.__smmFpsHiddenUnit)return;'
  if (-not $Text.Contains($drawTarget)) { throw "FPS hooks: could not locate Pb.prototype.draw" }
  $Text = $Text.Replace($drawTarget, $drawRepl)

  # 3. Pointer-down hook in Axe(e)
  $axeTarget = 'function Axe(e){if(Iwe()&&!$we(e.target)&&('
  $axeRepl = 'function Axe(e){if(window.__smmFps&&window.__smmFps.passThroughPointer&&window.__smmFps.passThroughPointer(e))return;if(window.__smmFps&&window.__smmFps.pointer&&window.__smmFps.pointer(e,Swe,eBe))return;if(Iwe()&&!$we(e.target)&&('
  if (-not $Text.Contains($axeTarget)) { throw "FPS hooks: could not locate Axe(e)" }
  $Text = $Text.Replace($axeTarget, $axeRepl)

  # 4. Pointer-move hook (360-degree mouse look when pointer-locked)
  $moveTarget = 'addEventListener("pointermove",e=>{e.button>=0&&e.button<=2&&'
  $moveRepl = 'addEventListener("pointermove",e=>{if(window.__smmFps&&(!window.__smmFps.passThroughPointer||!window.__smmFps.passThroughPointer(e))&&window.__smmFps.move&&window.__smmFps.move(e,Swe,eBe))return;e.button>=0&&e.button<=2&&'
  if (-not $Text.Contains($moveTarget)) { throw "FPS hooks: could not locate pointermove handler" }
  $Text = $Text.Replace($moveTarget, $moveRepl)

  # 5. Keydown hook (V cycles camera, Alt+H toggles HUD, Escape releases lock)
  # Inject right before if("F1"!==t) without altering inner if/else pairing
  $keySafeTarget = 'addEventListener("keydown",e=>{const t=e.code;if("F1"!==t)'
  $keySafeRepl = 'addEventListener("keydown",e=>{const t=e.code;if(Swe.on&&window.__smmFps){if(window.__smmFps.passThroughKey&&window.__smmFps.passThroughKey(e))return;if("Escape"===t&&window.__smmFps.escape&&window.__smmFps.escape(e))return;if(window.__smmFps.key&&window.__smmFps.key(e))return}if("F1"!==t)'
  if (-not $Text.Contains($keySafeTarget)) { throw "FPS hooks: could not locate keydown handler" }
  $Text = $Text.Replace($keySafeTarget, $keySafeRepl)

  # 6. Command override hook (packs yaw + pitch into Swe.ah / Swe.ar)
  $cmdTarget = '([g,H]=[Swe.ah,Swe.ar]),Swe.ah=g,Swe.ar=H}(A),'
  $cmdRepl = '([g,H]=[Swe.ah,Swe.ar]),(()=>{const _f=window.__smmFps&&window.__smmFps.command&&window.__smmFps.command(A,Swe.k);_f&&(Swe.k=_f[0],g=_f[1],H=_f[2])})(),Swe.ah=g,Swe.ar=H}(A),'
  if (-not $Text.Contains($cmdTarget)) { throw "FPS hooks: could not locate Swe.ah command update" }
  $Text = $Text.Replace($cmdTarget, $cmdRepl)

  # 7. Ranged target override hook (aims gun along FPS camera ray)
  $rngTarget = 'function vBe(e){let[t,A,n]=function(e){'
  $rngRepl = 'function vBe(e){let[t,A,n]=function(e){const _fr=window.__smmFps&&window.__smmFps.rangedTarget&&window.__smmFps.rangedTarget(e);if(_fr)return _fr;'
  if (-not $Text.Contains($rngTarget)) { throw "FPS hooks: could not locate vBe ranged target" }
  $Text = $Text.Replace($rngTarget, $rngRepl)

  # Mark as patched (safe JS comment in script tag)
  $Text = $Text.Replace('window.__smmMod={', '/* smm-fps-hooks */window.__smmMod={')
  return $Text
}

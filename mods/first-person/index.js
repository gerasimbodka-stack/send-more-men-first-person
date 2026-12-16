import { createViewmodel, weaponKind } from './viewmodel.js';

// True First-Person Camera & Modern CoD-Style HUD for SEND MORE MEN (direct control of a soldier)
// Toggle Camera: [V] (FIRST-PERSON -> SHOULDER -> VANILLA) | Toggle HUD: [Alt+H] | Mouse Look: left-click the battlefield

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function getWeaponLabel(u) {
  if (!u) return 'UNARMED';
  if (u.rng && u.rng.name) return String(u.rng.name).toUpperCase();
  if (u.T && u.T.ranged) {
    const map = {
      line: 'SMOOTH MUSKET',
      voltige: 'VOLTIGEUR MUSKET',
      baker: 'BAKER RIFLE',
      flintlock: 'FLINTLOCK PISTOL',
      bow: 'WAR BOW',
      longbow: 'LONGBOW',
      crossbow: 'CROSSBOW',
    };
    return map[u.T.ranged] || String(u.T.ranged).toUpperCase();
  }
  if (u.weapon) {
    const map = {
      bayonet: 'FIXED BAYONET',
      sabre: 'CAVALRY SABRE',
      palasch: 'HEAVY PALASCH',
      sword: 'OFFICER SWORD',
      lance: 'LANCE',
      spear: 'SPEAR',
      fists: 'UNARMED',
    };
    return map[u.weapon] || String(u.weapon).toUpperCase();
  }
  return 'SIDEARM';
}

const COMPASS_LABELS = [
  [0, 'E'],
  [45, 'SE'],
  [90, 'S'],
  [135, 'SW'],
  [180, 'W'],
  [225, 'NW'],
  [270, 'N'],
  [315, 'NE'],
];

const CAM_MODES = ['FIRST-PERSON', 'SHOULDER', 'VANILLA'];

export function init(M) {
  const style = document.createElement('style');
  style.id = 'smm-fps-hud-style';
  style.textContent = `
    #smm-fps-root {
      position: fixed;
      inset: 0;
      pointer-events: none;
      user-select: none;
      display: none;
      z-index: 9300;
      font-family: "Segoe UI", Inter, system-ui, -apple-system, sans-serif;
      color: #f4f6f8;
    }
    #smm-fps-root * { box-sizing: border-box; }

    #smm-fps-vig {
      position: fixed;
      inset: 0;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.14s ease-out;
      background: radial-gradient(circle at center, transparent 48%, rgba(190, 22, 22, 0.58) 100%);
    }

    #smm-fps-compass {
      position: fixed;
      top: 96px;
      left: 50%;
      transform: translateX(-50%);
      width: 280px;
      height: 28px;
      background: linear-gradient(90deg, transparent, rgba(10, 14, 20, 0.72) 18%, rgba(10, 14, 20, 0.72) 82%, transparent);
      overflow: hidden;
    }
    #smm-fps-compass-track { position: relative; width: 100%; height: 100%; }
    .fps-cmp-lbl {
      position: absolute;
      top: 6px;
      transform: translateX(-50%);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1px;
      color: rgba(240, 244, 248, 0.88);
      text-shadow: 0 1px 3px rgba(0,0,0,0.9);
    }
    .fps-cmp-caret {
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 4px solid transparent;
      border-right: 4px solid transparent;
      border-top: 5px solid #f2c96e;
    }

    #smm-fps-xhair {
      position: fixed;
      left: 50%;
      top: 50%;
      width: 0;
      height: 0;
    }
    .fps-xh-tick {
      position: absolute;
      background: rgba(255, 255, 255, 0.94);
      box-shadow: 0 0 2px rgba(0, 0, 0, 0.95);
    }
    .fps-xh-t { width: 2px; height: 8px; left: -1px; top: -14px; }
    .fps-xh-b { width: 2px; height: 8px; left: -1px; top: 6px; }
    .fps-xh-l { width: 8px; height: 2px; left: -14px; top: -1px; }
    .fps-xh-r { width: 8px; height: 2px; left: 6px; top: -1px; }
    .fps-xh-dot {
      position: absolute;
      width: 2px;
      height: 2px;
      left: -1px;
      top: -1px;
      background: #f2c96e;
    }

    #smm-fps-hitm {
      position: fixed;
      left: 50%;
      top: 50%;
      width: 22px;
      height: 22px;
      transform: translate(-50%, -50%) scale(0.85);
      opacity: 0;
      transition: opacity 0.09s ease-out, transform 0.09s ease-out;
    }
    #smm-fps-hitm::before, #smm-fps-hitm::after {
      content: "";
      position: absolute;
      left: 50%;
      top: 50%;
      width: 20px;
      height: 2px;
      background: #f6f7f9;
      box-shadow: 0 0 4px rgba(0,0,0,0.9);
    }
    #smm-fps-hitm::before { transform: translate(-50%, -50%) rotate(45deg); }
    #smm-fps-hitm::after { transform: translate(-50%, -50%) rotate(-45deg); }
    #smm-fps-hitm.kill::before, #smm-fps-hitm.kill::after { background: #ff443a; }
    body.smm-fps-active :is(#pcx, #pcme, #pcgr, #pclk) { visibility: hidden; }
    body.smm-fps-hud-visible :is(#pcl, #pcr, #pcp, #dmgp) { visibility: hidden; }
    body.smm-fps-hud-visible :is(#minimap, #hudmm) { margin-bottom: 94px; }
    #smm-fps-viewmodel {
      position: fixed;
      pointer-events: none;
      image-rendering: pixelated;
      z-index: 9299;
      display: none;
    }
    #smm-fps-hitm.show { opacity: 1; transform: translate(-50%, -50%) scale(1.1); }

    #smm-fps-bl {
      position: fixed;
      left: 26px;
      bottom: 24px;
      min-width: 228px;
      padding: 10px 14px;
      background: linear-gradient(90deg, rgba(10, 14, 20, 0.84), rgba(10, 14, 20, 0.35));
      border-left: 3px solid #f2c96e;
    }
    .fps-unit-name {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1.2px;
      color: rgba(235, 240, 246, 0.85);
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .fps-hp-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
    .fps-hp-num { font-size: 28px; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; }
    .fps-mor-pill { font-size: 10px; font-weight: 700; letter-spacing: 0.8px; padding: 2px 6px; background: rgba(255,255,255,0.12); }
    .fps-bar-track { width: 100%; height: 4px; background: rgba(255,255,255,0.16); margin-top: 7px; overflow: hidden; }
    .fps-bar-fill { height: 100%; background: #fff; }
    .fps-stam-track { width: 100%; height: 2px; background: rgba(255,255,255,0.1); margin-top: 4px; overflow: hidden; }
    .fps-stam-fill { height: 100%; background: #8ec5ff; }

    #smm-fps-br {
      position: fixed;
      right: 26px;
      bottom: 24px;
      min-width: 228px;
      padding: 10px 14px;
      text-align: right;
      background: linear-gradient(270deg, rgba(10, 14, 20, 0.84), rgba(10, 14, 20, 0.35));
      border-right: 3px solid #f2c96e;
    }
    .fps-wpn-name { font-size: 11px; font-weight: 700; letter-spacing: 1.2px; color: #f2c96e; text-transform: uppercase; margin-bottom: 2px; }
    .fps-ammo-row { display: flex; align-items: baseline; justify-content: flex-end; gap: 6px; font-variant-numeric: tabular-nums; }
    .fps-ammo-big { font-size: 28px; font-weight: 800; line-height: 1; }
    .fps-ammo-sub { font-size: 12px; font-weight: 600; color: rgba(240,244,248,0.68); }
    .fps-rld-wrap { margin-top: 7px; height: 4px; width: 100%; background: rgba(255,255,255,0.14); overflow: hidden; }
    .fps-rld-fill { height: 100%; background: #f2c96e; width: 0%; }
    .fps-hints { margin-top: 6px; font-size: 10px; font-weight: 600; letter-spacing: 0.6px; color: rgba(235,240,246,0.72); }

    .fps-cam-badge {
      position: fixed;
      top: 130px;
      left: 50%;
      transform: translateX(-50%);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 1.2px;
      color: #f2c96e;
      background: rgba(10, 14, 20, 0.78);
      padding: 3px 10px;
      opacity: 0;
      transition: opacity 0.25s ease;
    }
    .fps-cam-badge.show { opacity: 1; }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'smm-fps-root';
  root.innerHTML = `
    <div id="smm-fps-vig"></div>
    <div id="smm-fps-compass">
      <div id="smm-fps-compass-track"></div>
      <div class="fps-cmp-caret"></div>
    </div>
    <div id="smm-fps-cam-badge" class="fps-cam-badge"></div>
    <div id="smm-fps-xhair">
      <div class="fps-xh-tick fps-xh-t"></div>
      <div class="fps-xh-tick fps-xh-b"></div>
      <div class="fps-xh-tick fps-xh-l"></div>
      <div class="fps-xh-tick fps-xh-r"></div>
      <div class="fps-xh-dot"></div>
    </div>
    <div id="smm-fps-hitm"></div>
    <div id="smm-fps-bl">
      <div class="fps-unit-name" id="fps-uname">SOLDIER</div>
      <div class="fps-hp-row">
        <div class="fps-hp-num" id="fps-hp">100</div>
        <div class="fps-mor-pill" id="fps-mor">STEADY</div>
      </div>
      <div class="fps-bar-track"><div class="fps-bar-fill" id="fps-hp-bar"></div></div>
      <div class="fps-stam-track"><div class="fps-stam-fill" id="fps-stam-bar"></div></div>
    </div>
    <div id="smm-fps-br">
      <div class="fps-wpn-name" id="fps-wpn">MUSKET</div>
      <div class="fps-ammo-row">
        <span class="fps-ammo-big" id="fps-ammo">1</span>
        <span class="fps-ammo-sub" id="fps-ammo-sub">READY</span>
      </div>
      <div class="fps-rld-wrap"><div class="fps-rld-fill" id="fps-rld-bar"></div></div>
      <div class="fps-hints">[V] CAM &nbsp;•&nbsp; [ALT+H] HUD<span id="fps-lock-hint"></span></div>
    </div>
  `;
  document.body.appendChild(root);

  const elVig = root.querySelector('#smm-fps-vig');
  const elCmpTrack = root.querySelector('#smm-fps-compass-track');
  const elCamBadge = root.querySelector('#smm-fps-cam-badge');
  const elXhT = root.querySelector('.fps-xh-t');
  const elXhB = root.querySelector('.fps-xh-b');
  const elXhL = root.querySelector('.fps-xh-l');
  const elXhR = root.querySelector('.fps-xh-r');
  const elHitm = root.querySelector('#smm-fps-hitm');
  const elUName = root.querySelector('#fps-uname');
  const elHp = root.querySelector('#fps-hp');
  const elMor = root.querySelector('#fps-mor');
  const elHpBar = root.querySelector('#fps-hp-bar');
  const elStamBar = root.querySelector('#fps-stam-bar');
  const elWpn = root.querySelector('#fps-wpn');
  const elAmmo = root.querySelector('#fps-ammo');
  const elAmmoSub = root.querySelector('#fps-ammo-sub');
  const elRldBar = root.querySelector('#fps-rld-bar');

  let camMode = 0;
  let hudEnabled = true;
  let hudUnit = null;
  let lookUnit = null;
  let lastHp = 0;
  let dmgFlash = 0;
  let yaw = 0;
  let pitch = 0;
  let hitmTimer = null;
  let badgeTimer = null;
  let savedFov = null;
  let lockCanvas = null;
  let unlockTime = -Infinity;
  let shotTime = -Infinity;
  const viewmodel = createViewmodel(M.Gt);
  document.body.appendChild(viewmodel.canvas);

  function showCamToast(text) {
    elCamBadge.textContent = `CAM: ${text}`;
    elCamBadge.classList.add('show');
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => elCamBadge.classList.remove('show'), 1600);
  }

  function flashHitmarker(kill) {
    elHitm.classList.toggle('kill', kill);
    elHitm.classList.remove('show');
    void elHitm.offsetWidth;
    elHitm.classList.add('show');
    clearTimeout(hitmTimer);
    hitmTimer = setTimeout(() => elHitm.classList.remove('show'), 160);
  }

  function updateCompass(yawRad) {
    let deg = ((yawRad * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    let html = '';
    for (const [b, lbl] of COMPASS_LABELS) {
      let d = b - deg;
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      if (Math.abs(d) > 88) continue;
      const pct = 50 + (d / 88) * 48;
      html += `<span class="fps-cmp-lbl" style="left:${pct.toFixed(1)}%;">${lbl}</span>`;
    }
    elCmpTrack.innerHTML = html;
  }

  const TAU = 2 * Math.PI;
  const PITCH_LIMIT = 1.34;
  // Vanilla ar stores a cursor distance (0..2600). Local FPS commands keep
  // pitch and the low yaw bits here so the simulation can replay the same aim.
  const FPS_AIM = 4096;
  const AIM_SUBDIVISIONS = 16;
  const aimHeading = angle => Math.round(angle / TAU * 1024 + 1024) % 1024;

  function getControlledUnit() {
    const unit = M.fpsUnit?.();
    return unit?.active() ? unit : null;
  }

  function syncLook(unit) {
    if (lookUnit !== unit) {
      lookUnit = unit;
      yaw = Number.isFinite(unit.face) ? unit.face : 0;
      pitch = 0;
      shotTime = -Infinity;
      viewmodel.reset();
    }
  }

  function heading(unit) {
    if (camMode !== 0 || !M.fpsInput?.() || unit !== getControlledUnit()) return null;
    syncLook(unit);
    return yaw;
  }

  function command(unit, keys) {
    const angle = heading(unit);
    if (angle == null) return null;
    if (!M.fpsLocal()) return [keys, aimHeading(angle), 100];
    const turns = ((angle / TAU % 1) + 1) % 1;
    const steps = 1024 * AIM_SUBDIVISIONS;
    const packedYaw = Math.round(turns * steps) % steps;
    const packedPitch = Math.round((pitch + PITCH_LIMIT) * 1000);
    return [keys, Math.floor(packedYaw / AIM_SUBDIVISIONS),
      FPS_AIM + packedPitch * AIM_SUBDIVISIONS + packedYaw % AIM_SUBDIVISIONS];
  }

  function combatHeading(unit) {
    const pc = M.fpsControl?.(unit);
    if (!pc || pc.ah < 0 || pc.ar < FPS_AIM || !M.fpsLocal()) return null;
    return (pc.ah + ((pc.ar - FPS_AIM) % AIM_SUBDIVISIONS) / AIM_SUBDIVISIONS) * TAU / 1024;
  }

  function eye(unit) {
    const stance = unit.stance === 'prone' ? 0.47 : unit.stance === 'kneel' ? 1.12 : 1.56;
    const y = Math.max(unit.y + stance, M.md(unit.x, unit.z) + 0.36);
    return { x: unit.x, y, z: unit.z };
  }

  function combatRay(unit) {
    const angle = combatHeading(unit);
    if (angle == null) return null;
    const pc = M.fpsControl(unit);
    const elevation = Math.floor((pc.ar - FPS_AIM) / AIM_SUBDIVISIONS) / 1000 - PITCH_LIMIT;
    return {
      ...eye(unit),
      dx: Math.cos(angle) * Math.cos(elevation),
      dy: Math.sin(elevation),
      dz: Math.sin(angle) * Math.cos(elevation),
    };
  }

  function rangedTarget(unit) {
    const angle = combatHeading(unit);
    if (angle == null || unit.emplG || unit.G?.mortar) return null;
    const distance = clamp(unit.rng?.range?.[1] || 25, 2, 60);
    return [null, unit.x + Math.cos(angle) * distance, unit.z + Math.sin(angle) * distance, distance];
  }

  function projectile(projectile) {
    const unit = projectile.sh;
    if (!unit?.act?.A?.missile || unit.act.nade || unit.emplG || projectile.kind === 'nade') return;
    if (unit === getControlledUnit() && camMode === 0) shotTime = performance.now();
    const ray = combatRay(unit);
    if (!ray) return;
    const speed = Math.hypot(projectile.vx, projectile.vy, projectile.vz);
    projectile.x = projectile.x0 = ray.x;
    projectile.y = ray.y;
    projectile.z = projectile.z0 = ray.z;
    projectile.vx = ray.dx * speed;
    projectile.vy = ray.dy * speed;
    projectile.vz = ray.dz * speed;
  }

  function meleeTarget(unit, candidates, reach, canHit = () => true) {
    const ray = combatRay(unit);
    if (!ray) return null;
    let target = null;
    let distance = Infinity;
    const horizontal = ray.dx * ray.dx + ray.dz * ray.dz;
    for (const candidate of candidates) {
      if (candidate.team === unit.team || !candidate.alive || candidate.gone || !canHit(candidate)) continue;
      const x = candidate.x - ray.x;
      const z = candidate.z - ray.z;
      const radius = clamp(candidate.rad || 0.38, 0.24, 1.4);
      if (Math.hypot(x, z) > reach + radius * 0.5) continue;
      const along = (x * ray.dx + z * ray.dz) / horizontal;
      const lateral = (x * ray.dz - z * ray.dx) ** 2 / horizontal;
      if (lateral > radius * radius) continue;
      const halfChord = Math.sqrt((radius * radius - lateral) / horizontal);
      let near = Math.max(along - halfChord, 0.05);
      let far = Math.min(along + halfChord, distance, reach / Math.sqrt(horizontal));
      const height = candidate.down ? 0.56 : Math.max(0.6, candidate.bodyH() * candidate.sc);
      const bottom = candidate.y;
      const top = bottom + height;
      if (Math.abs(ray.dy) < 1e-6) {
        if (ray.y < bottom || ray.y > top) continue;
      } else {
        const a = (bottom - ray.y) / ray.dy;
        const b = (top - ray.y) / ray.dy;
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      if (near > far) continue;
      const endX = ray.x + ray.dx * near;
      const endY = ray.y + ray.dy * near;
      const endZ = ray.z + ray.dz * near;
      if (!M.fpsUnobstructed(ray.x, ray.y, ray.z, endX, endY, endZ)) continue;
      if (ray.y + ray.dy * near * 0.5 < M.md((ray.x + endX) / 2, (ray.z + endZ) / 2)) continue;
      distance = near;
      target = candidate;
    }
    return { target };
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }

  function releaseLock() {
    if (lockCanvas && document.pointerLockElement === lockCanvas) {
      unlockTime = performance.now();
      document.exitPointerLock();
    }
    lockCanvas = null;
  }

  function pointer(event, input, bits) {
    const unit = getControlledUnit();
    if (!unit || heading(unit) == null) return false;
    const canvas = document.getElementById('gl');
    const locked = !!canvas && document.pointerLockElement === canvas;
    if (!locked && event.target !== canvas) return false;
    input.mdrag = null;
    if (event.button === 0 && !locked) {
      lockCanvas = canvas;
      try {
        canvas.requestPointerLock()?.catch(error => console.warn('[SMM-FirstPerson] Pointer lock', error));
      } catch (error) {
        console.warn('[SMM-FirstPerson] Pointer lock', error);
      }
    } else if (event.button === 0) {
      input.lmb = true;
      input.latch |= bits.STRIKE;
    } else if (event.button === 2 && locked && (!unit.canShoot?.() || unit.wsM || unit.shieldy?.())) {
      input.rmb = true;
      input.latch |= bits.DEF;
    }
    return consume(event);
  }

  function move(event, input, bits) {
    const unit = getControlledUnit();
    const canvas = document.getElementById('gl');
    const locked = !!canvas && document.pointerLockElement === canvas;
    if (!unit || heading(unit) == null || (!locked && event.target !== canvas)) return false;
    if (locked) {
      yaw = ((yaw + (event.movementX || 0) * 0.0028) % TAU + TAU) % TAU;
      pitch = clamp(pitch - (event.movementY || 0) * 0.0024, -PITCH_LIMIT, PITCH_LIMIT);
      // Chromium emits a move with a changed button when the other button is held.
      if ((event.button === 0 && event.buttons & 1) || (event.button === 2 && event.buttons & 2)) {
        pointer(event, input, bits);
      }
    }
    if (!(event.buttons & 1)) input.lmb = false;
    if (!(event.buttons & 2)) input.rmb = false;
    return consume(event);
  }

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === lockCanvas && lockCanvas) {
      if (camMode !== 0 || !getControlledUnit() || !M.fpsInput()) releaseLock();
    } else if (lockCanvas) {
      unlockTime = performance.now();
      lockCanvas = null;
      M.fpsClear?.();
    }
  });

  function escape(event) {
    if (lockCanvas || performance.now() - unlockTime < 150) {
      releaseLock();
      M.fpsClear?.();
      return consume(event);
    }
    return false;
  }

  const spawnOpen = () => document.getElementById('smm-sp')?.style.display === 'flex';

  function passThroughKey(event) {
    return (event.code === 'F9' || event.code === 'F10' ||
      (event.altKey && ['KeyN', 'KeyS'].includes(event.code)) ||
      (spawnOpen() && event.code === 'KeyB')) && !!getControlledUnit();
  }

  function passThroughPointer(event) {
    return event.target?.closest?.('#smm-sp, #nap-hud-root') ||
      (event.button === 0 && document.body.classList.contains('smm-sp-placing'));
  }

  function key(event) {
    if (!M.fpsInput?.() || !getControlledUnit() ||
        event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
    if (event.code === 'KeyV' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (!event.repeat) {
        camMode = (camMode + 1) % CAM_MODES.length;
        releaseLock();
        M.fpsClear();
        if (camMode === 0) lookUnit = null;
        showCamToast(CAM_MODES[camMode]);
      }
      return consume(event);
    }
    if (event.code === 'KeyH' && event.altKey && !event.ctrlKey && !event.metaKey) {
      if (!event.repeat) hudEnabled = !hudEnabled;
      return consume(event);
    }
    return false;
  }

  window.__smmFps = { heading, aimHeading, command, combatHeading, key, escape, pointer, move,
    passThroughKey, passThroughPointer, projectile, rangedTarget, meleeTarget };

  function showDamage(target, attacker, before, aliveBefore) {
    if (attacker !== target && attacker === getControlledUnit() && attacker.team !== target.team &&
        target.hp < before) {
      flashHitmarker(aliveBefore && !target.alive);
    }
  }

  const soldier = M.Bb.prototype;
  const takeHit = soldier.takeHit;
  soldier.takeHit = function (attacker, ...args) {
    const before = this.hp;
    const aliveBefore = this.alive;
    const result = takeHit.call(this, attacker, ...args);
    if (attacker) showDamage(this, attacker, before, aliveBefore);
    return result;
  };

  // Armor glances bypass takeHit, but can still reduce HP.
  const resolveHit = soldier.resolveHit;
  const takeGlance = soldier.glance;
  const projHit = soldier.projHit;
  let glancingAttacker;
  soldier.resolveHit = function (target, ...args) {
    if (this !== getControlledUnit()) return resolveHit.call(this, target, ...args);
    const previous = glancingAttacker;
    glancingAttacker = this;
    try {
      return resolveHit.call(this, target, ...args);
    } finally {
      glancingAttacker = previous;
    }
  };
  soldier.projHit = function (projectile, ...args) {
    const attacker = projectile?.sh;
    if (!attacker || attacker !== getControlledUnit()) return projHit.call(this, projectile, ...args);
    const previous = glancingAttacker;
    glancingAttacker = attacker;
    try {
      return projHit.call(this, projectile, ...args);
    } finally {
      glancingAttacker = previous;
    }
  };
  soldier.glance = function (...args) {
    const before = this.hp;
    const aliveBefore = this.alive;
    const result = takeGlance.apply(this, args);
    if (glancingAttacker) showDamage(this, glancingAttacker, before, aliveBefore);
    return result;
  };

  function restoreFov(camera) {
    if (savedFov == null) return;
    camera.fov = savedFov;
    camera.updateProjectionMatrix();
    savedFov = null;
  }

  window.__smmCamOverride = function (camera) {
    const unit = getControlledUnit();
    window.__smmFpsHiddenUnit = unit && camMode === 0 ? unit : null;
    if (!unit || camMode === 2) {
      restoreFov(camera);
      if (!unit) lookUnit = null;
      return;
    }

    syncLook(unit);
    if (savedFov == null) savedFov = camera.fov;
    const fov = camMode === 0 ? 72 : 62;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    const { x, y, z } = eye(unit);
    const fx = Math.cos(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = Math.sin(yaw) * Math.cos(pitch);
    if (camMode === 0) {
      camera.position.set(x, y, z);
      camera.lookAt(x + fx, y + fy, z + fz);
    } else {
      const cx = x - fx * 4.6 - Math.sin(yaw) * 0.9;
      const cz = z - fz * 4.6 + Math.cos(yaw) * 0.9;
      camera.position.set(cx, Math.max(y + 1.1 - fy * 1.8, M.md(cx, cz) + 1.2), cz);
      camera.lookAt(x + fx * 18, y + fy * 10, z + fz * 18);
    }
    camera.updateMatrixWorld();
  };

  window.addEventListener('mousemove', event => {
    if (camMode !== 1 || !event.altKey || !M.fpsInput?.()) return;
    const unit = getControlledUnit();
    if (!unit) return;
    syncLook(unit);
    yaw += event.movementX * 0.004;
    pitch = clamp(pitch - event.movementY * 0.0032, -0.75, 0.75);
  });

  window.addEventListener('blur', releaseLock);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseLock();
  });

  const lockHint = root.querySelector('#fps-lock-hint');

  function tickHud(now) {
    requestAnimationFrame(tickHud);
    const u = getControlledUnit();
    const fps = !!u && camMode === 0;
    const ready = !!u && M.fpsInput() && !spawnOpen();
    if ((!fps || !ready) && lockCanvas) releaseLock();
    document.body.classList.toggle('smm-fps-active', fps);
    document.body.classList.toggle('smm-fps-hud-visible', fps && ready && hudEnabled);
    viewmodel.render(fps && ready ? u : null, now, shotTime);
    if (!ready || !hudEnabled) {
      root.style.display = 'none';
      if (!u) hudUnit = null;
      return;
    }

    root.style.display = 'block';
    lockHint.textContent = fps && ready && !document.pointerLockElement ? '  •  CLICK TO AIM' : '';

    if (u !== hudUnit) {
      hudUnit = u;
      lastHp = u.hp;
      dmgFlash = 0;
      elHitm.classList.remove('show');
      showCamToast(CAM_MODES[camMode]);
    } else {
      if (u.hp < lastHp - 0.5) dmgFlash = Math.min(1, dmgFlash + 0.55);
      lastHp = u.hp;
    }

    const hpMax = u.hpMax || 100;
    const hpPct = clamp((u.hp / hpMax) * 100, 0, 100);
    const lowHpAlpha = hpPct < 35 ? ((35 - hpPct) / 35) * 0.72 : 0;
    dmgFlash = Math.max(0, dmgFlash - 0.04);
    elVig.style.opacity = String(clamp(Math.max(lowHpAlpha, dmgFlash), 0, 0.92));

    updateCompass(camMode === 2 ? u.face : yaw);

    const spd = Math.hypot(u.vx3 || 0, u.vz3 || 0);
    const spread = Math.round(clamp(spd * 2.2 + (u.rec || 0) * 12, 0, 22));
    elXhT.style.transform = `translateY(${-spread}px)`;
    elXhB.style.transform = `translateY(${spread}px)`;
    elXhL.style.transform = `translateX(${-spread}px)`;
    elXhR.style.transform = `translateX(${spread}px)`;

    elUName.textContent = (u.T && u.T.name) || (u.D && u.D.short) || 'SOLDIER';
    elHp.textContent = String(Math.max(0, Math.round(u.hp)));
    elHpBar.style.width = `${hpPct.toFixed(1)}%`;
    elHpBar.style.backgroundColor = hpPct > 55 ? '#ffffff' : hpPct > 28 ? '#f2b84b' : '#ff4b3e';

    const stam = typeof u.stamK === 'function' ? clamp(u.stamK() * 100, 0, 100) : 100;
    elStamBar.style.width = `${stam.toFixed(1)}%`;

    const morLabel = u.morS === 'broken' ? 'ROUTING' : u.morS === 'wavering' ? 'WAVERING' : u.chg ? 'CHARGING' : 'STEADY';
    elMor.textContent = morLabel;
    elMor.style.color = u.morS === 'broken' ? '#ff6b5f' : u.morS === 'wavering' ? '#ffd166' : u.chg ? '#ffb366' : '#d6f0b0';

    const equipped = weaponKind(u, M.Gt);
    elWpn.textContent = equipped === 'shield' ? 'SHIELD' :
      u.rng === M.Gt.baker ? 'BAKER RIFLE' :
      u.rng === M.Gt.flintlock ? 'FLINTLOCK PISTOL' : getWeaponLabel(u);
    const isReloading = u.reload > 0 && u.rlMax > 0.1;
    if (u.rng) {
      if (isReloading) {
        const pct = clamp((1 - u.reload / u.rlMax) * 100, 0, 100);
        elAmmo.textContent = 'RLD';
        elAmmoSub.textContent = `${u.reload.toFixed(1)}s`;
        elRldBar.style.width = `${pct.toFixed(1)}%`;
        elRldBar.style.backgroundColor = '#f2c96e';
      } else {
        const ammo = u.rng.free ? Math.max(0, u.mag ?? 0) : 1;
        elAmmo.textContent = String(ammo);
        elAmmoSub.textContent = ammo ? 'READY' : 'EMPTY';
        elRldBar.style.width = '100%';
        elRldBar.style.backgroundColor = '#7ee08a';
      }
    } else {
      elAmmo.textContent = 'MELEE';
      elAmmoSub.textContent = '';
      elRldBar.style.width = '100%';
      elRldBar.style.backgroundColor = '#9eb4c8';
    }
  }

  requestAnimationFrame(tickHud);
  console.log('[SMM-FirstPerson] True FPS hook ready! Take a soldier with [F], then [V] cycles cameras.');
}

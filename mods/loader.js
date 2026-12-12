// External Mod Loader for SEND MORE MEN
(async function bootMods() {
  const M = window.__smmMod;
  if (!M) {
    console.error('[SMM-ModLoader] Missing window.__smmMod bridge');
    return;
  }

  const registry = (window.__smmMods = {
    loaded: [],
    errors: [],
    stepHooks: [],
  });

  // Dispatch per-simulation-step hooks cleanly from jit()
  window.__smmOnStep = function onSmmStep(dt) {
    for (let i = 0; i < registry.stepHooks.length; i++) {
      try {
        registry.stepHooks[i](dt);
      } catch (err) {
        console.error('[SMM-ModLoader] stepHook error:', err);
      }
    }
  };

  try {
    const res = await fetch('app://game/mods/manifest.json', { cache: 'no-store' });
    const manifest = await res.json();
    for (const mod of manifest.mods || []) {
      if (!mod.enabled) continue;
      try {
        const modNs = await import(mod.entry);
        if (typeof modNs.init === 'function') {
          await modNs.init(M, registry);
        }
        registry.loaded.push({ id: mod.id, name: mod.name, ns: modNs });
        console.log(`[SMM-ModLoader] Loaded mod: ${mod.name} (${mod.id})`);
      } catch (err) {
        registry.errors.push({ id: mod.id, error: String(err && err.stack || err) });
        console.error(`[SMM-ModLoader] Failed loading ${mod.id}:`, err);
      }
    }
  } catch (err) {
    registry.errors.push({ id: 'manifest', error: String(err && err.stack || err) });
    console.error('[SMM-ModLoader] Failed reading manifest.json:', err);
  }
})();

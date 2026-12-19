# SEND MORE MEN — FIRST-PERSON MODE

**A true eye-level First-Person Shooter camera, animated weapon viewmodels, pointer-lock mouse-look, and modern tactical HUD for *SEND MORE MEN*, used when you fight as one of your soldiers.**

![First-Person Voltigeur Firing Line](assets/shot1_voltigeur_fire.jpg)

## Features
* **3D soldiers (new in v2):** men and horsemen around you are animated 3D figures (running, kneeling, striking, aiming, flinching, falling), built automatically from the game's own unit drawing. Vehicles, beasts and very distant men are still sprites.
* **Weapons by type (new in v2):** separate first-person models for muskets, rifles, machine guns, submachine guns, assault rifles, energy weapons, pistols, bows, crossbows, spears and swords, with the game's own recorded sounds.
* **Aim down sights (right mouse)** for soldiers with a ranged weapon and no bayonet fixed; camera bob and recoil; a marker showing where a hit came from; first-person sounds.
* **Settings (`Alt+O`):** mouse sensitivity, field of view, invert Y, mod sound volume, camera bob, 3D soldiers on/off. A controller's right stick looks around.
* **True First-Person Camera (`[V]`):** Eye-level Three.js camera override (`FIRST-PERSON` → `SHOULDER` → `VANILLA`) with FOV 72, walk/run head-bob, recoil kick, and automatic player-sprite hiding.
* **Animated Weapon Viewmodels:** Visible first-person hands & weapons matching your soldier's gear (musket/bayonet, rifle, sword & shield, spear, etc.) with sway, firing recoil, reload animations, and melee swings/thrusts.
* **Pointer-Lock Mouse Look & WASD Steering:** Once you control a soldier, left-click the battlefield to lock the cursor and aim smoothly in 360° (press `ESC` to release).
* **Modern Tactical Shooter HUD (`[Alt+H]`):** Minimalist top compass, dynamic crosshair, hitmarker flash, bottom-left HP/stamina/morale card, bottom-right weapon/ammo/reload bar, and low-HP/damage vignette. Hidden when you are not controlling a soldier.

## 1-Click Install (Windows / Steam)
1. Close **SEND MORE MEN**.
2. [Download the auto-installer](https://github.com/gerasimbodka-stack/send-more-men-first-person/releases/latest/download/SMM-FirstPerson-AutoInstall.bat) and double-click it (or extract **`Source code (zip)`** from [Latest Release](https://github.com/gerasimbodka-stack/send-more-men-first-person/releases/latest) anywhere outside the game folder and run **`install_mod.bat`**). · [**Uninstall**](https://github.com/gerasimbodka-stack/send-more-men-first-person/releases/latest/download/SMM-Uninstall.bat)
3. Launch via Steam and start a battle.
4. **Take control of a soldier:** put the mouse cursor on one of your men and press **`F`** (controller: hold **VIEW**). The first-person camera turns on.
   * **Left-click** the battlefield once to lock the mouse, then move the mouse to look around (`ESC` frees it)
   * `V`: cycle camera (`FIRST-PERSON` → `SHOULDER` → `VANILLA`)
   * `Alt+H`: toggle the mod HUD
   * `F` again: leave the soldier

> **Note:** the game's **MAN VIEW** button is only an information panel. It does **not** turn this mod on — use **`F`**.

5. To update the mod, close the game and run the auto-installer again. To restore vanilla, run **`SMM-Uninstall.bat`** (or **`uninstall_mod.bat`** from the extracted ZIP).

## Keep the mod after game updates

A game update removes script mods. If you installed from the ZIP (keep the folder), you can have the mod put back automatically: in Steam open *SEND MORE MEN > Properties > Launch options* and enter, with your own folder path:

```
"C:\path\to\this-folder\SMM-Launch.bat" %command%
```

If a game update changes too much for the installer, the game starts without the mod and you need a newer mod version.

## Screenshots

| | |
|---|---|
| ![Voltigeur Fire](assets/shot1_voltigeur_fire.jpg) | ![Lancers Charge](assets/shot2_lancers.jpg) |
| ![Castle Siege Sword](assets/shot3_siege_sword.jpg) | ![Wall Ladder](assets/shot4_ladder.jpg) |
| ![Gate Assault](assets/shot5_gate.jpg) | ![Minuteman Ambush](assets/shot6_minuteman.jpg) |

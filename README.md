# AimFinder — GPU WebGL2 Sensitivity, Flick, Zoom & FOV Finder Pro (FPS / TPS)

Lokální 3D GPU webová aplikace (**WebGL2** + raw hardware **`pointerrawupdate`** vstup + *Pointer Lock API*) pro nalezení optimální citlivosti (`cm/360°`), **DPI**, **ADS/Zoom násobiče (MDV %)** a **FOV** pro hry jako **Hunt: Showdown 1896**, **Overwatch 2**, **Marvel Rivals**, **Apex Legends**, **CS2** a **Valorant**.

## Hlavní funkce
- **GPU WebGL2 3D Engine (144–240+ FPS, `<1 ms` render):**
  - Procedurální 3D taktická střelnice v GLSL (anti-aliased mřížka, vzdálenostní pásma `10/20/30 m`, stropní světla, hloubková mlha).
  - 3D osvětlené cíle (Blinn-Phong + Fresnel rim glow), **3D rozpad na částice**, **3D laserová trasírka**, **3D FPS zbraň s recoil animací a zábleskem** i **3D 3rd-Person postava přes pravé/levé rameno** (Marvel Rivals styl).
  - Nízkolatenční `desynchronized` kontext + raw `pointerrawupdate` bez VSync zpoždění + okamžitá zpětná vazba pod zaměřovačem (`OVER +° / UNDER -° / CLEAN ms`).
- **5 ověřených internetových metod hledání sensitivity (plně auto-vyhodnocené):**
  1. **Auto-PSA (ioStux 4-kroková rychlá i 7-kroková plná `0.50×–1.50× → 0.95×–1.05×`)** — slepé A vs. B bloky vyhodnocené čistě z telemetrie flicků bez subjektivního hádání.
  2. **TenZ / BardOZ Flick Konvergence** — střídá Pokeball micro-flicky a široké 35–50° flicky pro nalezení rovnováhy.
  3. **Viscose / Voltaic Biomechanický Range Finder** — slepě otestuje zóny Zápěstí / Hybrid / Paže, změří přímost dráhy a „tension-release“ stabilitu zastavení a určí optimální rozsah (rychlejší pro OW2/Rivals, přesnější pro Hunt).
  4. **Struth Plynulost → Flick Potvrzení** — najde nejrychlejší tracking bez třesu a doladí ho Center-Reset flicky.
  5. **Oblivity Slepý Sweep** — náhodně promíchá 5–9 skrytých citlivostí a proloží Gaussovu křivku *Výkon vs. cm/360°* s živými váhami priorit.
- **Pro Flick Lab & 11 scénářů:** *Center-Reset SpiderShot*, *Sixshot / Gridshot (3 simultánní koule)*, *Pokeball Micro-Precision*, *Multi-Angle Flicks*, *Strafe-Click (Hunt Duel)*, *Létající/Vertikální cíle*, *180° Otočky*, *Tracking*, *Target Switching*, *ADS / Zoom Finder* a *FOV Finder*.
- **Kalibrace myši (10cm reálné DPI, test akcelerace & živý Polling Rate Hz)**, **WASD pohyb + skok**, **Crosshair editor**, **Osa X vs. Y**, **Dlouhodobý Aimlabs profil (Confidence %)** a **Hunt: Showdown `attributes.xml` generátor**.

## Požadavky a spuštění
Vyžaduje pouze **Python 3.9+** (nulové externí knihovny). Pro nejnižší možnou latenci doporučeno otevřít v nativním **Chrome / Edge** v režimu **⛶ Celá obrazovka**.

### Windows
Spusť dvojklikem [start.bat](start.bat) nebo z terminálu:
```bash
py server.py 8765
```
Poté otevři: **http://127.0.0.1:8765**

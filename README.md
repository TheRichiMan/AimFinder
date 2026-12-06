# AimFinder — AI Sensitivity, Zoom & FOV Finder Pro (FPS / TPS)

Lokální 3D webová aplikace (s využitím *Pointer Lock API* pro přesný 1:1 pohyb myši) pro nalezení optimální citlivosti (`cm/360°`), **DPI**, **ADS/Zoom násobiče (MDV %)** a **FOV** pro FPS i 3rd-Person hry jako **Hunt: Showdown 1896**, **Overwatch 2**, **Marvel Rivals**, **Apex Legends**, **CS2** a **Valorant**.

## Hlavní funkce
- **3D FPS & 3rd-Person (TPS) Engine:** Přepínání mezi pohledem z první osoby a třetí osoby přes pravé/levé rameno (reálná paralaxa ve stylu Marvel Rivals), nastavitelné Horizontal FOV (`70°–120°`), Fullscreen režim, volitelný **WASD pohyb + skok**, **Crosshair editor** a **Sensitivity Randomizer**.
- **8 tréninkových a diagnostických drillů:**
  - *Flicky & Přestřelení* (měří trajektorii, overshoot vs. undershoot, mikrokorekce, chybu osy X vs. Y)
  - *Strafe-Click (Hunt: Showdown Duel)* (pohyblivé siluety, click-timing na hlavu)
  - *Tracking* (detekce třesu/jitteru vs. zaostávání/lag)
  - *Target Switching* (3 pohyblivé cíle s HP bary najednou)
  - *Létající / Vertikální cíle* (test osy Y pro Pharah, Echo, Iron Mana apod.)
  - *180° Otočky & Podložka*
  - *ADS / Zoom Finder* (míření pravým tlačítkem + přepočet na Monitor Distance %)
  - *FOV Finder* (A/B/C srovnání zorných polí + zrakové pohodlí)
- **Slepý „Oblivity“ Sweep:** Náhodně prostřídá celé spektrum skrytých citlivostí bez placebo efektu a vykreslí Gaussovu křivku *Výkon vs. cm/360°* s živými váhami priorit.
- **Kalibrace Myši (DPI & Polling Rate):** 10cm test skutečného DPI (*DPI Deviation*), test Windows akcelerace myši a živý měřič Polling Rate (Hz).
- **Převodník her & Hunt: Showdown `attributes.xml` generátor:** Přesné přepočty sensitivity (včetně poměru osy Y) a hotový XML config pro všechny optiky v Hunt: Showdown 1896.
- **Dlouhodobý pasivní AI profil & lokální AI můstek:** Ukládá detailní telemetrii do `data/` a podporuje načítání nových AI presetů přes `data/ai_preset.json`.

## Požadavky a spuštění
Vyžaduje pouze **Python 3.9+** (nulové externí knihovny).

### Windows (nejrychlejší)
Spusť dvojklikem:
```bat
start.bat
```

### Ručně z terminálu
```bash
py server.py 8765
```
Poté otevři v prohlížeči: **http://127.0.0.1:8765**

## Struktura projektu
- `server.py` – lokální HTTP server + REST API pro ukládání telemetrie a AI presety
- `start.bat` – spouštěč pro Windows
- `public/index.html`, `public/styles.css` – rozhraní aplikace
- `public/js/engine3d.js` – 3D FPS/TPS engine s Pointer Lock, WASD, ADS optikami a vlastním zaměřovačem
- `public/js/telemetry.js` – záznam trajektorie myši, detekce overshoot/undershoot, X/Y chyb a jitteru
- `public/js/games.js` – herní yaw konstanty, MDV/Focal Length ADS matematika, DPI poradce a Hunt XML generátor
- `public/js/adaptive.js` – adaptivní lokální algoritmus, Oblivity Sweep solver, dlouhodobý AI profil a FOV analyzátor
- `public/js/app.js` – hlavní řadič UI, grafy a synchronizace s lokálním API

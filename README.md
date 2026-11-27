# F.L.U.X — Frequency & Link Utility eXplorer

![F.L.U.X logo](desktop/icon.png)

**F.L.U.X** is an RF telemetry link-budget calculator for air-to-ground radio links, such as a drone or aircraft talking to a ground station.

You enter the radios (frequency, power, antennas, RF ports), the flight (altitude, speed, distance) and the environment. It then tells you:
- **whether the link works** at your mission distance, and how fast it is in each direction
- **what to change** if it doesn't (power, antenna, cable, channel width, height), with each fix recalculated
- **how far** you can go for a given speed, and the **TX power** you need for a given speed and distance
- **whether your frequency or range is ISM or non-ISM**, and whether it is licence-exempt in India, with the gazette references to prove it

It runs in any browser, and as a desktop app for Windows, Linux and macOS. It needs no account or server and works offline.

## Getting started

There are three ways to run it. All of them run the same app.

| Way | What to do |
|---|---|
| **Desktop app** (no install) | Download the file for your system from the **Releases** page of this repository and start it (details below). |
| **Straight from the folder** | Open `index.html` in a browser. No build step is needed. |
| **Local web server** | `python -m http.server 8765` in this folder, then open http://localhost:8765 |

### Desktop apps

| System | File (Releases page) | How to start |
|---|---|---|
| Windows 10/11 (Intel/AMD) | `FLUX-1.0.0-windows-x64.exe` | Double-click it. If SmartScreen warns "unknown publisher", click **More info → Run anyway** (the exe is not code-signed). |
| Windows on ARM | `FLUX-1.0.0-windows-arm64.exe` | Same as above. |
| Linux x64 / ARM64 | `FLUX-1.0.0-linux-x64.tar.gz`, `…-linux-arm64.tar.gz` | `tar xzf FLUX-*.tar.gz`, then `./flux`. Run `./install.sh` to add it to the applications menu (no sudo). |
| macOS Apple Silicon (M1–M4) | `FLUX-1.0.0-macos-apple-silicon.zip` | Unzip and drag **FLUX.app** to Applications. The app is not notarised by Apple, so before the first start run `xattr -dr com.apple.quarantine /Applications/FLUX.app` in Terminal, or open it once and then choose **System Settings → Privacy & Security → Open Anyway**. |
| macOS Intel | `FLUX-1.0.0-macos-intel.zip` | Same as above. |

Each desktop app is a single small program (3–8 MB) that has the whole web app built in:
- It serves the app only to your own computer, on `127.0.0.1:47615`. Nothing is sent anywhere, apart from the optional Google Fonts request.
- It opens the app in its own window, using Edge, Chrome, Chromium or Brave in app mode, whichever is installed. If none of those is installed, it opens a tab in your default browser. To always use the default browser, set `FLUX_BROWSER=default`.
- Close the window to quit; the program stops by itself about 10 s later.
- It works fully offline, including the PDF report: the PDF libraries are bundled.
- Settings and presets are kept between runs, because the window always uses the same local address and its own browser profile. The profile is in `%APPDATA%\FLUX` on Windows, `~/Library/Application Support/FLUX` on macOS and `~/.config/FLUX` on Linux.
- If you start it while it is already running, it opens another window on the running copy.

## Features
- **Simple / Expert setup mode**: Simple (the default) has four short panels:
  - **Frequency**: band, frequency, waveform and bandwidth, common to both units.
  - **Transmit power**: the air unit's and the ground unit's power.
  - **Antennas & RF ports**: number of ports, how they work (separately, simultaneously or MIMO), and per port an Omni, Helical, Patch or Sector antenna with its gain.
  - **Air unit flight**: altitude and speed, plus the ground antenna height.

  Everything else keeps a standard value, listed under *Standard values in use*: 10 dB fade margin, 65 % efficiency, 2 dB implementation loss, k = 4/3, clear weather, 60 % Fresnel clearance, no obstacle, NF 6 dB, and cables and connectors.
  In **Expert** every field shows its default and a **↺ default** link to restore it. Clearing a field also falls back to its default.
- **Distances in metres** throughout. The slant range is the true straight-line distance between the antennas over the curved Earth, shown to 0.1 m.
- **Freq Bands tab**: for your operating frequency it shows (1) whether it is an **ISM band** under ITU Radio Regulations No. 5.138 / 5.150 (India is ITU Region 3), and (2) whether it is **licence-exempt in India** per NFAP-2025 Annexure-1 and the gazette notification (GSR number). It also writes a ready-to-copy statement with references, lists the India licence-exempt and licensed telemetry bands and the worldwide ITU ISM bands, and checks EIRP and port power where the limit was verified (2.4, 5 and 6 GHz). Primary sources: NFAP-2025 (DoT, effective 30.12.2025), GSR 47(E)/2026, GSR 1048(E)/2018, 47 CFR 2.106 (ITU RR text).
- **Help tooltips**: every input has an ⓘ icon that explains it in plain language, with typical values. Hover over it, tap it, or reach it with Tab.
- **Air + ground unit cards**: TX power (dBm/mW/W), rated *total* or *per port*, NF, supported frequency range, 1–4 RF ports,
  port mode (single / switched one-at-a-time / simultaneous diversity / adaptive MIMO), static or moving platform (speed, bank), and antenna height.
- **Per-port antenna and cable**: 14 antenna types (dipole, blade, collinear, patch, helical, Yagi, dish …) with polarisation, beamwidths, tilt and tracking.
  The gain (dBi) is editable in every mode, so a 15 dBi patch is just the "Patch" type with 15 typed in, or "Custom antenna (my own dBi)" with Omni/Directional.
  The beam width follows the gain automatically: directional G ≈ 26000/(θaz·θel) (Stutzman & Thiele), omni G ≈ 101/θel.
  Coax type (LMR-100A…600, RG-58/174/316, custom dB/m) × length + connectors → loss at the operating frequency.
- **Nerd stats switch** (top right). When it's off (the default), you see the essentials: the verdict, a mission check (required speed at the mission distance), the air and ground output power, and the problems with their fixes.
  When it's on, you also get the KPI tiles, the geometry view, the charts, the budget ledger, the range table, every optimisation tip, the Range Map tab and the Theory tab.
- **Expected Throughput tab**: enter the speed you need and see how far it reaches downlink, uplink and in both directions. It also shows what you can expect at the mission distance, a speed-vs-distance chart and the range for every speed step.
  If the speed doesn't reach the mission distance, it lists the changes that would get it there: TX power, channel width, or a shorter mission.
- **Output power** of both units is always shown. It gives the total output in dBm and mW/W, the power per port, the rating basis, and the EIRP radiated toward the other unit.
- **Minimalist theme**: neutral dark instrument styling (Inter + JetBrains Mono), with one accent colour, violet for air/downlink and green for ground/uplink. **☀ Light / ☾ Dark** in the header switches themes, and the charts, geometry and coverage map follow it.
  The choice is saved in this browser (not in shared links). On the first visit it follows your system's light/dark setting.
- **Verdict card** at the top: one‑line answer (works reliably / works but not reliably / too slow / fails) plus downlink and uplink speed, safety margin, reliable range, and range for your required speed.
- **Diagnosis & suggestions**: pass/fail chips (frequency, line of sight, margin, required speed, antenna aim, polarisation). For each problem it shows *what is wrong*, *why it matters* and *how to fix it*.
  Each fix with numbers (TX power, a higher‑gain ground antenna, a cable swap, channel width, antenna or flight height, tracking/tilt, polarisation, MIMO) is **re‑calculated with that change applied**, and the → result is shown.
- **ⓘ info buttons** on every result tile, ledger row, table column and chart.
- **Link analysis** (both directions): animated geometry with Fresnel zone and earth bulge, a full budget ledger, throughput, margin, SINR, Doppler and warnings.
- **Throughput ⇄ distance** table and charts: the maximum range for every rate step.
- **Required power solver**: target throughput + distance → the TX power needed, plus the result for every channel bandwidth and a power-vs-distance curve.
- **Range map**, cable/antenna explorer, theory page with sources, and a live self-test.
- **Presets ▾** menu: load the built-in scenarios or your own presets; **Save current settings as a preset…** with a name you choose (kept in this browser); delete one with ✕; **Export my presets** / **Export current settings** to a `.json` file; **Import** a presets file (or an old settings file). Name clashes become "Name (2)".
- **↺ Reset**: puts every setting back to its default (after a confirmation). Saved presets are kept.
- **⤓ PDF report**: downloads an A4 PDF with the result, mission check, output power, frequency-band status and statement, diagnosis and fixes, full configuration and assumptions, link geometry and charts, link budget, speed-vs-distance and rate-step tables. It uses jsPDF, from the bundled `vendor/` copy or else cdnjs. If neither loads, it falls back to the print dialog ("Save as PDF").
- **ISM / non-ISM for any frequency range**: the module supported range (Expert), the band range and the occupied channel (Simple), and a range checker on the Freq Bands tab show whether the range is ISM, non-ISM or mixed. A mixed range is split into sub-ranges, each with its India licence status.
- Share link (the whole configuration in the URL) and light/dark theme.

## How the app works

### Files
| File | Role |
|---|---|
| `index.html` | Page layout: header, tabs, panels, dialogs. |
| `rf.js` | **The RF engine.** Pure calculation with no UI code. It runs in the browser and in Node (`require('./rf.js')`). |
| `app.js` | The UI. It holds the settings, draws the panels, calls the engine and renders the results, the PDF, presets and the Freq Bands data. |
| `charts.js` | A small canvas line-chart helper (theme-aware). |
| `styles.css` | Dark and light themes. |
| `vendor/` | jsPDF + AutoTable for the PDF report, local copies with a CDN fallback. |
| `desktop/` | The desktop launcher (Go) and the build tool. |
| `tests.js` | Checks the engine against reference values. |

### What happens when you change a value
1. **Settings.** Every input writes into one settings object (`state`). Empty fields fall back to the default listed for them, and the settings are saved in the browser automatically.
2. **Geometry.** From ground distance and the two antenna heights, the engine works out:
   - the true **slant range** over a spherical Earth: s² = (h₂−h₁)² + 4(R+h₁)(R+h₂)·sin²(θ/2), θ = D/R
   - the elevation angle at each end, with the 4/3-Earth (k-factor) refraction model
   - the radio horizon, Earth bulge and Fresnel-zone clearance along the path
3. **Path loss** = free-space loss (ITU-R P.525) + knife-edge diffraction when the Fresnel zone is blocked (ITU-R P.526) + gas absorption + rain (ITU-R P.838-3) + any extra loss you enter.
4. **Each RF port**: TX power per port (split from the module's total if rated that way), cable and connector loss at the operating frequency, antenna gain *at the actual elevation angle* (from beamwidth, tilt and tracking), and polarisation mismatch (including aircraft bank).
5. **Combining ports**: by port mode, single / switched / simultaneous diversity (signals add) / MIMO (independent streams, used only when it is faster).
6. **Receiver**: noise floor = −174 dBm/Hz + 10·log₁₀(bandwidth) + noise figure. Doppler from the air unit's speed lowers the usable SINR on OFDM waveforms.
7. **Speed**: the SINR picks the fastest modulation step that still has the implementation loss and fade margin in hand. The steps are the 802.11 MCS table or LoRa SF7–SF12, depending on the waveform. That PHY rate × MAC efficiency is the throughput.
8. This is done **both ways** (downlink air→ground, uplink ground→air) and repeated over a grid of distances. The results feed the range tables and the speed-vs-distance charts. A bisection search gives the maximum range per speed, and the required-power solver.
9. **Diagnosis**: each failed check suggests a fix. Each fix is recalculated with that change applied, and the result is shown next to it.

### Tabs
- **Link analysis**: verdict, mission check, output power, diagnosis. With nerd stats on, it also shows the geometry, ledger and charts.
- **Expected throughput**: the speed you need → the distance you get.
- **Required power**: the speed and distance you need → the TX power needed.
- **Cable & antenna**: compare cable and antenna options.
- **Freq bands**: ISM and India licence status of a frequency or range.
- **Range map** and **Theory** appear only with nerd stats on.

## Building the desktop apps

You need **Go 1.26 or newer** (https://go.dev/dl/). Nothing else is needed: Go cross-compiles, so one Windows, Linux or Mac machine builds all six files.

```powershell
.\build.ps1
```

On Linux or macOS:
```sh
./build.sh
```

To build only some targets, add part of their name, e.g. `.\build.ps1 windows` or `./build.sh macos`.

What the build does (`desktop/build/main.go`):
1. Copies the web files (`index.html`, `app.js`, `rf.js`, `charts.js`, `styles.css`, `vendor/`) into `desktop/web/`. They are embedded in the program, so **rebuild after changing the web app**.
2. Makes the Windows icon, version info and manifest from `desktop/icon.png`.
3. Builds the launcher (`desktop/main.go`) for Windows x64/ARM64, Linux x64/ARM64 and macOS Apple Silicon/Intel. The builds are static, with no cgo and no runtime to install.
4. Packages each build into `dist/`:
   - Windows: a single `.exe`
   - Linux: a `.tar.gz` with the program, an icon, a `.desktop` entry and `install.sh`
   - macOS: a `.zip` with `FLUX.app`, including the icon and Info.plist

   File permissions are set correctly even when building on Windows.

To change the version number, edit `appVersion` in `desktop/build/main.go`. To change the icon, replace `desktop/icon.png` (512×512); `desktop/icon.svg` is its source.

**Signing:** the files are not code-signed. Windows SmartScreen and macOS Gatekeeper will ask once (see the table above). To get rid of those prompts you need a Windows code-signing certificate and an Apple Developer ID with notarisation. Neither is needed for the app to work.


## Verification
`node tests.js` checks the engine (`rf.js`) against reference values from ITU-R P.525 / P.526 / P.838-3,
IEEE 802.11 sensitivity tables, the Semtech SX1276 datasheet, Times Microwave LMR datasheets and Li & Cimini (2001).
The same checks run live in the **Theory & Verification** tab.

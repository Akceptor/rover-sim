# Bundled location presets

## Mission Planner mode: presets or Custom

With `npm.cmd run sim -- --mission-planner`, the **Location** selector beside
terrain status and **Retry terrain** offers the offline presets plus
**Custom · Mission Planner**. Choose an option and click **Load location**.

Presets load their bundled terrain without downloading. The backend supplies
absolute latitude, longitude and altitude to ArduPilot's JSON simulator, so
Mission Planner's Simulation map marker can stay anywhere. Weather and local
time follow the preset.

If SITL has already connected, disarm before changing location. The backend
holds physics and asks you to stop and start SITL in Mission Planner, keeping
the backend and browser open. The GPS override activates on the new SITL
session; physics remains held until fresh simulation/GPS telemetry confirms
the selected location and altitude. No manual map-coordinate changes are needed.
Choosing a preset before the first SITL connection avoids this extra restart.

**Custom · Mission Planner** is the default and downloads terrain at Mission
Planner's selected start, with validated cache reuse. Switching from a preset
to Custom also requires restarting SITL so its navigation estimator initializes
at the map-selected start again. Custom terrain can still fail where source
data is missing; choose a preset to use a complete offline patch instead.

## Launcher-owned SITL: preset startup

Run `npm.cmd run sim -- --choose-location` in Windows, or double-click
`start-location-picker.cmd`. On macOS/Linux use `npm run sim -- --choose-location`.
Open `http://127.0.0.1:8090`, select a **Location**, and click **Load
location**. The launcher waits for that choice before starting SITL with the
selected terrain's latitude, longitude and elevation. Physics starts
automatically when the world is ready. Drive through Mission Planner as usual.

All preset terrain patches and satellite colours are committed in `assets/terrain/`.
The picker does not need a download or a populated runtime cache. Weather still
uses its normal online lookup and offline fallback; the correct IANA timezone
is bundled with every preset.

| Preset | Centre | Elevation range across map | Offline asset |
| --- | --- | --- | --- |
| Kyiv · Feofaniya | 50.3375, 30.475 | about 56 m | `feofaniya.json` |
| Lviv · northern hills | 49.88, 24.055 | about 72 m | `lviv.json` |
| Lviv · Stryiskyi Park steps | 49.82894, 24.027389 | about 40 m | `stryiskyi-park.json` |
| Lima · Rímac hills | -12.0259746, -77.0282052 | about 120 m | `lima.json` |
| Cusco · Andes | -13.485, -71.98 | about 185 m | `cusco.json` |
| Andes · mountain ravine | -13.49, -72.01 | about 206 m | `andes.json` |

Elevation ranges are measured across the mesh and rounded to metres. The park
patch is 320 × 320 m and the other patches are 960 × 960 m. All maps have
a small level spawn pad.

At **Stryiskyi Park steps**, point about 7° right of the default heading and
drive roughly 8 m to the top of the three-step flight. The nearest open bench
is around 7 m behind spawn. The cockpit map marks both. The stairs use the
mapped step count with inferred riser heights and a short upper approach to
meet the elevation raster. [Mapped stairway](https://www.openstreetmap.org/way/948948309)

![Location picker and Lima terrain](locations.png)

For launcher-owned SITL, choose the location before SITL starts. The dropdown locks after loading so an
active autopilot cannot be moved to a different region. To change presets, stop
the launcher and launch the picker again. If loading an asset fails, **Retry
terrain** retries without restarting the backend.

`--standalone --choose-location` also works for keyboard testing without SITL.
In standalone mode (including
`npm run standalone`), **Stop physics** unlocks **Location**, the map picker and
**Load location**. You can change presets, load a saved/custom location or reload
the current location without restarting the backend. Location loading remains
disabled while standalone physics is running.

The default `npm run sim` still loads Feofaniya automatically.
In `--mission-planner` mode, **Custom** takes its start from Mission Planner's
Simulation map and automatically reuses a bundled patch when its selected
coordinates match one of these exact origins. `--choose-location` cannot be combined with
`--mission-planner`, `--flat` or `--playground`.

## Data provenance

Every asset retains exact GEM-15 source URLs, Sentinel-2 scene ID and acquisition
date, source resolutions, EGM96 home elevation, and licence attribution. These
four additional patches were downloaded and validated on 2026-11-20 using the
existing importer. Their metadata is embedded in the JSON under `sources`.
No credentials or API keys are used.

Ground shape is Google GEM-15 bare-earth DTM with 15 m source spacing, resampled
to a 7.5 m output grid of 129 × 129 vertices. Colours come from historical
Copernicus Sentinel-2 imagery. Buildings, streets and individual obstacles are
not reconstructed; trees and rocks are generated. See [terrain data limits and
attribution](terrain.md).

Candidate areas with missing source data were excluded. The preset catalogue
contains only complete patches tested with the importer; other map-selected
locations can still have source coverage gaps. Successful arbitrary-location
downloads remain cached separately in `.run/terrain-cache/`.

`npm test` checks every bundled file's grid, coordinates, colours, provenance and
measured elevation range, and proves loading presets never calls the downloader.
`npm run test:locations` uses Chrome and native SITL to select Lima through the
dropdown and verifies its actual SITL home, timezone, collisions and narrow
layout. It reserves HTTP 8103, UDP 9010/14568 and TCP 5794/5796.

`npm run test:location-reload` uses Chrome and an offline standalone backend to
check loading, driving/stopping, changing presets and reloading the same preset.
It reserves HTTP 8111 and writes its screenshot under `.run/location-reload/`.

`npm run test:terrain-selector` uses Chrome and native SITL to verify preset GPS
overrides against an Australian start, restart handling for a live region
change, return to Custom, terrain collisions and narrow layout. It reserves
HTTP 8104, UDP 9011/14569 and TCP 5798/5800.

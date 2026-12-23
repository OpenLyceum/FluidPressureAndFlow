# Fluid Pressure and Flow

**[Launch the simulation](https://openlyceum.github.io/FluidPressureAndFlow/)**

An interactive physics simulation about pressure in fluids at rest and in motion:
how pressure grows with depth, why a fluid speeds up through a constriction, and
how fast water leaves a hole in a tank.

A SceneryStack recreation of the [PhET Interactive
Simulations](https://phet.colorado.edu/) simulation of the same name.

## Features

- **Under Pressure** — hydrostatics in four vessels: a plain pool, a pair of
  trapezoidal chambers that prove pressure does not care about shape, a
  Pascal's-principle press, and a mystery pool where the fluid density or the
  planet's gravity has to be worked out from a barometer reading.
- **Flow** — an incompressible fluid through a pipe you reshape by dragging its
  wall. Marker dots and an injectable grid make the velocity field visible;
  barometers, speedometers and a flux meter make continuity and Bernoulli's
  equation measurable.
- **Water Tower** — Torricelli's law and the parabola that follows from it. Open
  the hole, raise the tank, attach a hose and aim it, and measure the jet.
- Three unit systems — metric, atmospheres and imperial — across every readout,
  optionally matched across all three screens.
- Full keyboard navigation and screen-reader support, in English, Spanish and
  French.
- Installable and playable offline as a Progressive Web App.

## Quick Start

Requires **Node 26+** (run `nvm alias default 26` to select it locally). npm warns on
older Node, where scripts may fail. In Claude Code cloud sessions, `.claude/hooks/session-start.sh`
installs Node 26 and dependencies automatically.

```bash
npm install
npm start
```

Then open the URL Vite prints (by default <http://localhost:5173>).

## Scripts

| Command | Description |
|---|---|
| `npm start` / `npm run dev` | Start Vite dev server |
| `npm run build` | Type-check + production build → `dist/` |
| `npm run build:single` | Type-check + self-contained single-file HTML build |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit tests (includes memory-leak suite) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:browser` | Run the sim's Playwright specs in `tests/browser/` |
| `npm run test:fuzz` | Playwright fuzz smoke: pointer (`?fuzz`) + keyboard (`?fuzzBoard`), with `?ea`, 30s each |
| `npm run test:fuzz -- 90` | Same fuzz for 90 seconds (`--duration 90` or `FUZZ_DURATION=90` also work) |
| `npm run test:fuzz:quick` | Shorter fuzz smoke (10s) |
| `npm run test:fuzz:long` | Longer fuzz smoke (300s) |
| `npm run test:soak` | By-hand leak soaks: headless, then browser |
| `npm run test:soak:headless` | Headless soak only (`tests/soak/headless.soak.ts`) |
| `npm run test:soak:browser` | Browser soak only (`tests/soak/browser.spec.ts`) |
| `npm run test:architecture` | Node tests of the dependency-cruiser and Biome plugin rules |
| `npm run check` | TypeScript type check (sources, scripts and tests) |
| `npm run watch` | TypeScript type check in watch mode |
| `npm run lint` | Biome check (warnings fail too) |
| `npm run check:unused` / `npm run knip` | Report unused files, exports, and dependencies (also a required CI step) |
| `npm run check:architecture` | dependency-cruiser layer and cycle rules on `src/` (also in pre-push, release and CI) |
| `npm run format` | Auto-format all files |
| `npm run fix` | Lint + auto-fix |
| `npm run icons` | Regenerate PNG icons from `public/icons/icon.svg` |
| `npm run release` | `check && lint && check:architecture && build && test`, then version patch + push tags |
| `npm run clean` | Remove `dist/` |

## Tech Stack

- [SceneryStack](https://scenerystack.org/) — scenery, kite, dot, axon, sun,
  scenery-phet and joist
- TypeScript, Vite, Vitest, Playwright, Biome
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) ^2 for offline support

## License

GNU Affero General Public License v3.0 or later — see [OpenLyceum org license](https://github.com/OpenLyceum/.github/blob/main/LICENSE).

## Contributing

See the [organization contributing
guide](https://github.com/OpenLyceum/.github/blob/main/CONTRIBUTING.md).
Physics and architecture are documented in [`doc/model.md`](doc/model.md) and
[`doc/implementation-notes.md`](doc/implementation-notes.md); attribution for the
original simulation is in [`CREDITS.md`](CREDITS.md).

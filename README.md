# Shatter

Shatter is a neon top-down space-rock shooter that runs entirely in the browser. You fly an inertial ship through a 1280 x 720 wrapping field, split tumbling rocks with gravity-curved shots, and survive an enemy saucer while a solid star at the center pulls bullets and rocks into bent paths.

## Install

```bash
npm ci
```

## Development

```bash
npm run dev
```

Open the local Vite URL in a browser.

## Production Build

```bash
npm run build
```

The static site is written to `dist/` with `dist/index.html` as its entry point.

## Controls

- Turn: `Left` / `Right` or `A` / `D`
- Thrust: `Up` or `W`
- Fire: `Space`
- Pause: `Esc` or `P`
- Menus: `Up` / `Down` or `W` / `S`, confirm with `Enter` or `Space`, back with `Esc`

## Proof

The required proof artifacts are committed under `proof/`. They can be regenerated from the built game with:

```bash
npm run build
npm run proof
```

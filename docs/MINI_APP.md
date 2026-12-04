# Telegram Help Desk Mini App

The Mini App is served from `/miniapp/` by the existing Vercel project. Its frontend is a purpose-built React 18.3 + Vite interface using the official `@tma.js/sdk-react` integration. It uses Inter typography, Lucide icons, Telegram theme variables, and lightweight CSS motion. It does not use a generic component kit or a second data source.

## Interface

- The app canvas follows Telegram's `secondary_bg_color`.
- Grouped content surfaces are a restrained tint of `hint_color` over the canvas; text, muted copy and headings follow Telegram's text, hint and link colors.
- Solid cream icon tiles distinguish topic and action icons.
- The profile shortcut sits in the top-right corner with a thin Telegram link-color ring.
- There is no in-page Back control and no bottom navigation. Navigation is handled by Telegram's native Back Button.
- Home, topics, results, article and profile views share the same rounded-container system, Inter typography and subtle entrance/hero motion.
- Reduced-motion preferences are respected. Buttons and cards use a restrained solid tap ripple.

## Telegram SDK lifecycle

The app initializes `@tma.js/sdk-react` before rendering and mounts the Mini App and native Back Button before changing their state. It binds theme and viewport CSS variables, expands the viewport, requests fullscreen when supported, and calls `miniApp.ready()` after viewport setup completes or times out.

The SDK owns theme and viewport updates. The app combines device safe-area and Telegram content-safe-area insets to avoid clipping under the status bar, Telegram chrome, or device navigation areas. Unsupported fullscreen features are handled without breaking the rest of the app.

For local Vite development only, a mock Telegram environment is installed if no Telegram launch context is available. It does not provide authenticated init data, so search and prepared sharing still require opening the app from Telegram.

## Existing API and trust boundary

The frontend reuses the existing `/api/miniapp` endpoint and the single `data/knowledge.json` dataset.

- `GET /api/miniapp` returns the public category counts and indexed answer total.
- `POST /api/miniapp` accepts `{ initData, query, category }`, verifies Telegram's signed raw `initData`, applies the existing deterministic search engine and returns source-linked results.
- `POST /api/miniapp` with `{ action: 'prepare-share', initData, itemId }` verifies the same signed session and calls Telegram Bot API `savePreparedInlineMessage`.

The server verifies the HMAC signature and the `auth_date` freshness using the existing `BOT_TOKEN`. Client-side profile data is display-only and never authenticates a request. The frontend sanitizes answer HTML using a strict element allowlist before rendering it.

The bot launcher, crawler, knowledge dataset, source configuration, search engine and Telegram bot handlers remain separate from the frontend and are not modified by this UI rebuild.

## Checks

```bash
npm run check:miniapp
npm run miniapp:test
npm run build:miniapp
npm run check
npm run runtime:test
npm run validate
npm run search:test
npm run search:engine:test
```

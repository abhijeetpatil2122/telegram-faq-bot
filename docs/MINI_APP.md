# Telegram Help Desk Mini App

The Mini App is served from \`/miniapp/\` by the existing Vercel project. The frontend is React 18.3 + Vite, using the official \`@tma.js/sdk-react\` integration and the \`@telegram-apps/telegram-ui\` component library (TGUI). It reuses the single generated \`data/knowledge.json\` dataset, \`config/categories.json\`, and \`scripts/search-engine.mjs\`. No second crawler, dataset, database or generative-answer system is introduced.

## Launch

The bot's \`/start\` and \`/app\` Rich Messages include a \`web_app\` button pointing to \`https://telegram-faq-bot.vercel.app/miniapp/\`. The button is intended for private chats. Optionally set \`FAQ_MINI_APP_URL\` in Vercel if the canonical URL changes.

To set a persistent menu button, use @BotFather \`/setmenubutton\` and the same HTTPS URL. This is a separate BotFather setting and is not changed automatically.

## Frontend

- React 18.3 and Vite 7 build the static app into \`miniapp/dist\`.
- TGUI provides the Telegram-styled application root, buttons, cells, sections, placeholders and loading states. Its styles are imported from \`@telegram-apps/telegram-ui/dist/styles.css\`.
- The official \`@tma.js/sdk-react\` package initializes the Telegram Mini Apps SDK. The frontend mounts the Mini App, theme parameters, viewport and native Back Button before using their stateful methods.
- Theme and viewport CSS variables are bound by the SDK. Layout uses Telegram theme colors and both safe-area and content-safe-area insets.
- The native Telegram Back Button is the navigation control. The app maintains an internal view stack and restores the previous scroll position.
- Prepared sharing calls the existing API and then uses the SDK's \`shareMessage\` function. If the prepared-message flow is unavailable, the existing inline-query flow is used as a fallback.
- The profile reads Telegram launch user data locally for display only. It is never used as proof of identity.

For local browser preview, the SDK environment is mocked only in Vite development mode. The mock contains no authenticated user data, so search and prepared sharing still require a real Telegram launch.

## API and trust boundary

- \`GET /api/miniapp\` returns public category counts and the total number of indexed entries.
- \`POST /api/miniapp\` accepts \`{ initData, query, category }\`, verifies the signed Telegram \`initData\`, applies the existing deterministic search ranking and returns up to 30 source-linked results.
- The same endpoint accepts \`{ action: 'prepare-share', initData, itemId }\`, validates the same signed session, finds the canonical knowledge entry and calls Bot API \`savePreparedInlineMessage\` for that user.

The server verifies the raw \`initData\` using Telegram's HMAC-SHA-256 scheme and the existing \`BOT_TOKEN\`, checks \`auth_date\` freshness and only then trusts the parsed user ID. Client-side launch user data is display-only and is never used for authentication. The browser sanitizes canonical answer HTML through a strict element allowlist before rendering it.

The Mini App does not request contact, location, biometric or write-access permissions because FAQ search does not need them.

## Checks

\`\`\`bash
npm run miniapp:test
npm run check:miniapp
npm run build:miniapp
npm run check
npm run runtime:test
npm run validate
npm run search:test
npm run search:engine:test
\`\`\`

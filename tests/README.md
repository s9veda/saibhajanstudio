# Tests

Node.js native test runner (`node:test`) files with `.test.mjs` extension. Run all tests from the repo root:

```bash
npm test
# or one file
node --test tests/api.route-contracts.test.mjs
```

No test needs live Turso, R2, Sai Commons, or network access. Tests import TypeScript modules directly with Node and use fake env/query layers.

## Test Files

- `alphabet.index.test.mjs` - A–Z index normalization, pointer mapping, and jump targets.
- `api.cache-contracts.test.mjs` - ETag/Cache-Control/304 behavior and batched session queries.
- `api.authorization.test.mjs` - Who may write what through the Worker: 401/403/allowed per route and role, `createdBy` taken from the session, and reads that name only the caller (everyone, for an admin)
- `api.route-contracts.test.mjs` - Real route handlers with fakes: bhajan validation/CRUD/merge, sessions/templates centerIds, pitch validation, singer proxy to Sai Commons, R2 media upload/serve/range/list/delete/proxy/cleanup, legacy pptx media, `MEDIA_PUBLIC_BASE_URL`.
- `api.turso.test.mjs` - Turso Hrana v2 URL normalization, parameter encoding, query/error mapping.
- `cache.test.mjs` - `DataCache` hydration, SWR, dedupe, 304, invalidation safety, storage errors; `fetchConditionalJson` ETag/error behavior.
- `i18n.localization.test.mjs` - All 8 locale dictionaries have key and placeholder parity with English, and static `t(...)` keys resolve.
- `kvStorage.test.mjs` - IndexedDB storage and its fallback behavior.
- `live.sessionFile.test.mjs` - Live session CSV/JSON export/parse and loaded-item resolution/dedupe.
- `pitch.filters.test.mjs` - Pitch filtering/grouping helpers.
- `presentation.lyrics.test.mjs` - Slide lyrics expansion and formatting.
- `presentation.navigation.test.mjs` - Slide navigation/keyboard rules.
- `presentation.pptx.test.mjs` - PPTX encode/decode and import/export helpers.
- `presentation.templates.test.mjs` - Template layout defaults, resolution, and operations.
- `singer.merge.test.mjs` - Singer merge helpers.
- `song.filters.test.mjs` - Song filtering/sorting helpers.
- `web-api-integration.test.mjs` - `app-env.mjs` forwarding for dev/prod/web and related config behavior.
- `web.alerts.test.mjs` - Alert/confirm queue behavior.
- `web.share.test.mjs` - Web share/clipboard behavior.

## Notes

- Update contract tests when you change validation, route contracts, or cache headers.
- The i18n parity test fails if any of `en, es, hi, fr, it, ru, te, ta` has missing keys or different `{placeholder}` names.
- Test modules import `.ts` files without a `"type": "module"` in `src/package.json`; Node prints a `MODULE_TYPELESS_PACKAGE_JSON` warning. This warning is expected.

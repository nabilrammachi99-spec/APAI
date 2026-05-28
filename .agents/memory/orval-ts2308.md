---
name: Orval TS2308 collision fix
description: How to fix TS2308 "already exported" errors when Orval generates both api.ts and types/ subfolder with same names.
---

## Rule
When Orval generates `GetXxxParams` in both `generated/api.ts` (Zod schemas) and `generated/types/getXxxParams.ts` (TS types), re-exporting both from `lib/api-zod/src/index.ts` via `export * from './generated/types'` causes TS2308.

**Why:** The barrel `generated/types/index.ts` re-exports the `*Params` files which clash with same-named Zod schemas in `api.ts`.

**How to apply:** In `lib/api-zod/src/index.ts`, replace `export * from "./generated/types"` with individual named exports that skip the `*Params` files:
```typescript
export * from "./generated/api";
// List each types/ file except getXxxParams files:
export * from "./generated/types/candle";
export * from "./generated/types/healthStatus";
// ... etc
```
Run `pnpm run typecheck:libs` to confirm no TS2308 errors.

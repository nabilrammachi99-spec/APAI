---
name: React state naming conventions
description: State variable naming pitfall — never shadow browser globals.
---

## Rule
Never name React state variables `interval` or `setInterval` — they shadow the browser global `window.setInterval`.

**Why:** `const [interval, setInterval] = useState(...)` causes `window.setInterval(fn, ms)` calls inside useEffect to call the React state setter instead of the timer API, causing runtime errors.

**How to apply:** Use explicit names like `activeTf`/`setActiveTf` for timeframe state, or prefix with `selected` / `active` / `current`. Always use `window.setInterval` / `window.clearInterval` in useEffect to be safe.

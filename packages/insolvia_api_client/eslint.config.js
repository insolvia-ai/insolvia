// Rules live in the repo root's `eslint.base.js`. That file is not named
// `eslint.config.js` on purpose — see its header for what breaks when a
// discoverable flat config sits at the repo root.
import base from '../../eslint.base.js';

// src/generated/ is written by `npm run generate`; its diff is reviewed
// against the spec, not linted.
export default [{ ignores: ['src/generated/'] }, ...base];

// Hostile text, the attr payload: the scan and the household live in tests/lib/hostile-names.mjs.
// Run: node --test tests/hostile-names-attr.test.mjs
process.env.HOSTILE_PASS = 'attr';
await import('./lib/hostile-names.mjs');

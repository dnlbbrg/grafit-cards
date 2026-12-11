// Hostile text, the markup payload: the scan and the household live in tests/lib/hostile-names.mjs.
// Run: node --test tests/hostile-names-markup.test.mjs
process.env.HOSTILE_PASS = 'markup';
await import('./lib/hostile-names.mjs');

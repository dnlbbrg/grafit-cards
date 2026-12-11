// Hostile text, the url payload: the scan and the household live in tests/lib/hostile-names.mjs.
// Run: node --test tests/hostile-names-url.test.mjs
process.env.HOSTILE_PASS = 'url';
await import('./lib/hostile-names.mjs');

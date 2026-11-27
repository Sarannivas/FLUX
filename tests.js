// node tests.js — verifies the engine against published / textbook reference values
const RF = require('./rf.js');
const r = RF.selfTest();
for (const t of r) console.log(`${t.ok ? 'PASS' : 'FAIL'}  ${t.name.padEnd(58)} got ${t.got.toFixed(3)}  expected ${(+t.exp).toFixed(3)} ±${t.tol}`);
const fail = r.filter(t => !t.ok).length;
console.log(`\n${r.length - fail} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

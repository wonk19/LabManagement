const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
const code=html.slice(html.indexOf('function parseDeadline('),html.indexOf('function normalizePayload('));
vm.runInThisContext(code);
for(const [input,expected] of [
 ['2026/12/3 9:5','2026-12-03 09:05'],
 ['12월 3일 오후 3시','2026-12-03 15:00'],
 ['11월 25일(수)','2026-11-25'],
 ['2026. 12. 3.','2026-12-03'],
 ['20261203','2026-12-03'],
 ['2026-12-03T18:00','2026-12-03 18:00'],
 ['2026-12-03 12am','2026-12-03 00:00'],
 ['2026-12-03 12pm','2026-12-03 12:00'],
 ['2026-12-02 오전','2026-12-02 오전'],
 ['12월 8-11(5.6)','12월 8-11(5.6)'],
 ['바로','바로'],['2026-02-29','2026-02-29'],
 ['2024-02-29','2024-02-29'],['2026-12-03 25:00','2026-12-03 25:00']
]) assert.equal(parseDeadline(input,2026).text,expected,input);
assert.equal(parseDeadline('2026-02-29').order,Infinity);
const rows=[
 {c0:'late',c2:'2026/12/4',c3:'A'},
 {c0:'unknown',c2:'바로'}, {c0:'',c2:''},
 {c0:'early',c2:'2026-12-03 9:00'},
 {c0:'same',c2:'2026-12-03 09:00'},
 {c0:'mid',c2:'2026-12-03 18:00'}
];
const before=JSON.stringify(rows),sorted=normalizeDeadlines(rows);
assert.deepEqual(sorted.map(x=>x.c0),['early','same','mid','late','unknown','']);
assert.equal(JSON.stringify(rows),before);
assert.equal(sorted[3].c3,'A');
assert.deepEqual(normalizeDeadlines(sorted),sorted);
assert(html.includes('admin: normalizeDeadlines(state.admin)'));
console.log('PASS: inline script syntax; 14 date formats; invalid date; stable sort; row integrity; immutability; idempotence; Firebase echo normalization.');

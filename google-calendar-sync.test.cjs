const fs=require('fs'),vm=require('vm'),crypto=require('crypto'),assert=require('assert/strict');
const props=new Map(), store=new Map(), calls=[];let rows=[],status={},failPatch=false,failAfterInsert=false;
const context={console:{log(){},error(){}},Date,Set,Number,JSON,Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest(_,s){return [...crypto.createHash('sha256').update(s).digest()]}},
PropertiesService:{getScriptProperties(){return {getProperties:()=>Object.fromEntries(props),setProperties:o=>Object.entries(o).forEach(([k,v])=>props.set(k,v)),getProperty:k=>props.get(k)||null,setProperty(k,v){props.set(k,v)}}}},
LockService:{getScriptLock(){return {waitLock(){},tryLock(){return true},releaseLock(){}}}},
ScriptApp:{getProjectTriggers:()=>[],newTrigger:()=>({timeBased(){return this},everyMinutes(){return this},create(){}})},
UrlFetchApp:{fetch(url,opt){if(opt.method==='patch')status={...status,...JSON.parse(opt.payload)};return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(opt.method==='get'?rows:status)}}},
Calendar:{CalendarList:{get:()=>({id:'wonk19@gmail.com'})},Events:{get(c,id){if(!store.has(id))throw Error('404 Not found');return store.get(id)},insert(b){calls.push(['insert',b.id]);store.set(b.id,{...b});if(failAfterInsert){failAfterInsert=false;throw Error('network timeout')}return b},patch(b,c,id){calls.push(['patch',id]);if(failPatch)throw Error('403 forbidden');const old=store.get(id)||{}; const merged={...old,...b,id}; for(const field of ['start','end']) { merged[field]={...(old[field]||{}),...b[field]}; for(const k of Object.keys(merged[field]))if(merged[field][k]===null)delete merged[field][k]; if(merged[field].date && merged[field].dateTime)throw Error('Invalid start time'); } store.set(id,merged);return {id}}}}};
vm.createContext(context);vm.runInContext(fs.readFileSync('google-calendar-sync.gs','utf8'),context);
const event=(id,more={})=>({id,title:'Example',date:'2026-12-01',...more});
rows=[event('old',{gcalEventId:'original-id'}),event('legacy-zero',{time:'12:00',endTime:'12:00'})];context.setup();context.syncCalendar();assert.equal(calls.length,0);
rows.push(event('new'));context.syncCalendar();assert.equal(calls.length,1);assert.match(calls[0][1],/^[a-v0-9]{5,1024}$/);context.syncCalendar();assert.equal(calls.length,1);
rows[0].title='Edited';context.syncCalendar();assert.deepEqual(calls[1],['patch','original-id']);
rows.push(event('retry'));failAfterInsert=true;assert.throws(()=>context.syncCalendar());let count=store.size;context.syncCalendar();assert.equal(store.size,count);assert.equal(calls.filter(c=>c[0]==='insert').length,2);
failPatch=true;rows[0].title='Again';assert.throws(()=>context.syncCalendar());assert.equal(status.phase,'error');assert.equal(calls.filter(c=>c[0]==='insert').length,2);failPatch=false;context.syncCalendar();assert.equal(status.phase,'ready');
rows=[];context.syncCalendar();assert.equal(store.size,count);
let b=context.bodyFor(event('midnight',{time:'23:30'}));assert.equal(b.end.dateTime,'2026-12-02T00:30:00');
assert.throws(()=>context.bodyFor(event('bad',{date:'2026-02-30'})));assert.throws(()=>context.bodyFor(event('bad',{time:'12:00',endTime:'11:00'})));
const before=calls.length;context.pauseSync();rows=[event('paused')];context.syncCalendar();assert.equal(calls.length,before);
assert.equal(context.bodyFor(event('allday')).end.date,'2026-12-02');
console.log('PASS: baseline, new, unchanged, edit ID, retry after uncertain insert, API failure, recovery, empty input, midnight, invalid date/time, pause, all-day.');
// One invalid changed row must not block an unrelated valid new event.
context.setup();
rows=[event('invalid-new',{time:'12:00',endTime:'12:00'}),event('valid-after-invalid')];
const beforeMixed=store.size;
assert.throws(()=>context.syncCalendar());
assert.equal(store.size,beforeMixed+1);assert.equal(status.failed,1);
rows[0].endTime='13:00';context.syncCalendar();assert.equal(status.failed,0);
console.log('PASS: legacy equal-time setup and invalid-row isolation/recovery');

// Calendar PATCH merges nested fields: explicitly clear the opposite time representation.
rows=[event('switch-kind')];context.syncCalendar();
const switchId='lm'+context.hash('wonk19@gmail.com:switch-kind');
rows[0].time='07:25';context.syncCalendar();
assert.equal(store.get(switchId).start.date,undefined);
assert.equal(store.get(switchId).start.dateTime,'2026-12-01T07:25:00');
rows[0].time='';context.syncCalendar();
assert.equal(store.get(switchId).start.date,'2026-12-01');
assert.equal(store.get(switchId).start.dateTime,undefined);
assert.equal(store.get(switchId).start.timeZone,undefined);
assert.equal(status.failed,0);
console.log('PASS: all-day -> timed -> all-day PATCH preserves ID and clears conflicting fields');

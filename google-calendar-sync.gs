/** LabManagement -> Google Calendar. Run setup once, then sync runs every minute. */
const SYNC = {
  root: 'https://labmanagement-be6d2-default-rtdb.firebaseio.com/labManagement',
  owner: 'wonk19@gmail.com', zone: 'Asia/Seoul', prefix: 'lm_event_', version: 1
};
function setup() {
  const p = PropertiesService.getScriptProperties();
  const primary = Calendar.CalendarList.get('primary');
  if (primary.id !== SYNC.owner) throw new Error('Run as ' + SYNC.owner);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (!p.getProperty('calendar')) {
      const events = readEvents();
      const baseline = {};
      events.forEach(e => { baseline[key(e.id)] = JSON.stringify({hash: fingerprint(e), googleId: e.gcalEventId || '', baseline: true}); });
      p.setProperties(baseline);
      p.setProperty('calendar', primary.id);
    }
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'syncCalendar')) {
      ScriptApp.newTrigger('syncCalendar').timeBased().everyMinutes(1).create();
    }
    p.setProperty('enabled', 'true');
    writeStatus({enabled: true, phase: 'ready', checkedAt: new Date().toISOString(), pending: 0});
    console.log('Ready. New and edited dashboard events sync every minute. Existing unchanged events were not copied.');
  } finally { lock.releaseLock(); }
}
function readEvents() {
  const raw = firebase('/dashboard/events', 'get');
  if (raw === null) return [];
  if (typeof raw !== 'object') throw new Error('Invalid event collection');
  const rows = Object.values(raw).filter(e => e !== null);
  const seen = new Set();
  rows.forEach(e => {
    if (!e || typeof e.id !== 'string' || !e.id || seen.has(e.id)) throw new Error('Missing or duplicate event ID');
    seen.add(e.id);
  });
  return rows;
}
function key(id) { return SYNC.prefix + hash(id); }
function hash(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}
function fingerprint(e) {
  // Baseline even legacy rows with invalid time ranges; validate only when sending a change.
  return hash(JSON.stringify([String(e.id), String(e.title || ''), String(e.date || ''), String(e.time || ''), String(e.endTime || '')]));
}
function validDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) return false;
  const dt = new Date(d + 'T00:00:00Z');
  return Number.isFinite(dt.getTime()) && dt.toISOString().slice(0,10) === d;
}
function nextDate(d) { return new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0,10); }
function bodyFor(e) {
  if (!e || !e.title || !validDate(e.date)) throw new Error('Invalid event title/date');
  const body = {summary: String(e.title), description: 'Synced from Lab Management dashboard',
    extendedProperties: {private: {labManagementId: String(e.id)}}};
  if (!e.time) {
    body.start = {date: e.date, dateTime: null, timeZone: null};
    body.end = {date: nextDate(e.date), dateTime: null, timeZone: null};
  } else {
    const re = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!re.test(e.time) || (e.endTime && !re.test(e.endTime))) throw new Error('Invalid event time');
    if (e.endTime && e.endTime <= e.time) throw new Error('End time must be after start time');
    let endDate = e.date, end = e.endTime;
    if (!end) {
      const minutes = Number(e.time.slice(0,2)) * 60 + Number(e.time.slice(3)) + 60;
      if (minutes >= 1440) endDate = nextDate(e.date);
      end = String(Math.floor(minutes / 60) % 24).padStart(2,'0') + ':' + String(minutes % 60).padStart(2,'0');
    }
    body.start = {date: null, dateTime: e.date + 'T' + e.time + ':00', timeZone: SYNC.zone};
    body.end = {date: null, dateTime: endDate + 'T' + end + ':00', timeZone: SYNC.zone};
  }
  return body;
}
function firebase(path, method, data) {
  const opt = {method: method, muteHttpExceptions: true};
  if (data !== undefined) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(data); }
  const r = UrlFetchApp.fetch(SYNC.root + path + '.json', opt);
  if (r.getResponseCode() < 200 || r.getResponseCode() >= 300) throw new Error('Firebase HTTP ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
}
function writeStatus(s) { s.version = SYNC.version; firebase('/googleSync', 'patch', s); }
function upsert(calendar, e, previous) {
  const body = bodyFor(e);
  // Keep the original browser-created Google ID. Never insert when an existing ID fails.
  const existing = previous.googleId || e.gcalEventId;
  if (existing) return Calendar.Events.patch(body, calendar, existing, {sendUpdates: 'none'}).id;
  const deterministicId = 'lm' + hash(calendar + ':' + e.id);
  try {
    const found = Calendar.Events.get(calendar, deterministicId);
    if (found.status === 'cancelled') throw new Error('Managed event was deleted in Google; review required');
    if (!found.extendedProperties || !found.extendedProperties.private || found.extendedProperties.private.labManagementId !== e.id) throw new Error('Event ID ownership mismatch');
    return Calendar.Events.patch(body, calendar, deterministicId, {sendUpdates: 'none'}).id;
  } catch (err) {
    if (!/not found|404/i.test(String(err))) throw err;
  }
  body.id = deterministicId;
  return Calendar.Events.insert(body, calendar, {sendUpdates: 'none'}).id;
}
function syncCalendar() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  const p = PropertiesService.getScriptProperties();
  try {
    if (p.getProperty('enabled') !== 'true') return;
    const calendar = p.getProperty('calendar');
    if (calendar !== SYNC.owner) throw new Error('Run setup first');
    const events = readEvents(), started = Date.now();
    const saved = p.getProperties();
    let changed = 0, failed = 0, pending = 0;
    for (const e of events) {
      const previous = JSON.parse(saved[key(e.id)] || '{}');
      const digest = fingerprint(e);
      if (previous.hash === digest) continue;
      if (Date.now() - started > 45000 || changed + failed >= 20) { pending++; continue; }
      try {
        const googleId = upsert(calendar, e, previous);
        p.setProperty(key(e.id), JSON.stringify({hash: digest, googleId: googleId}));
        changed++;
      } catch (err) {
        failed++; console.error('Event ' + e.id + ': ' + String(err));
      }
    }
    // Missing dashboard events are retained in Google; no mass deletion from a partial/empty read.
    writeStatus({enabled: true, phase: failed ? 'error' : 'ready', checkedAt: new Date().toISOString(), changed: changed, failed: failed, pending: pending});
    if (failed) throw new Error(failed + ' event(s) need attention; see execution log');
  } catch (err) {
    try { writeStatus({enabled: true, phase: 'error', checkedAt: new Date().toISOString()}); } catch (_) {}
    throw err;
  } finally { lock.releaseLock(); }
}
function pauseSync() {
  PropertiesService.getScriptProperties().setProperty('enabled', 'false');
  writeStatus({enabled: false, phase: 'paused', checkedAt: new Date().toISOString()});
}
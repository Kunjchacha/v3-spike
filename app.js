const $ = id => document.getElementById(id);
const db = new Promise((ok, no) => {
  const r = indexedDB.open('spike', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('entries', { keyPath: 'id' }); r.result.createObjectStore('config'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function run(store, mode, fn) {
  const t = (await db).transaction(store, mode);
  const r = fn(t.objectStore(store));
  return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
}
const say = text => { $('status').textContent = text; };
async function draw(message) {
  const all = (await run('entries', 'readonly', s => s.getAll())).sort((a, b) => b.at.localeCompare(a.at));
  $('list').replaceChildren(...all.map(e => Object.assign(document.createElement('li'), { textContent: `${e.sent ? 'Saved' : 'Waiting'} · ${new Date(e.at).toLocaleString('en-GB')}` })));
  say(message || `${all.filter(e => !e.sent).length} waiting to be saved`);
}
let busy = false;
async function sync() {
  if (busy) return;
  busy = true;
  let message;
  try {
    const config = await run('config', 'readonly', s => s.get('setup'));
    if (!config) message = 'Enter the setup details first';
    else {
      const waiting = (await run('entries', 'readonly', s => s.getAll())).filter(e => !e.sent).slice(0, 50);
      // text/plain keeps this a simple request: Apps Script cannot answer a CORS preflight
      const res = await fetch(config.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ secret: config.secret, entries: waiting.map(({ id, at }) => ({ id, at })) }) });
      const reply = await res.json();
      if (!reply.ok) message = `Not saved: ${reply.error}`;
      else {
        await run('entries', 'readwrite', s => { waiting.forEach(e => s.put({ ...e, sent: true })); return {}; });
        message = `Sheet has ${reply.total} entries`;
      }
    }
  } catch (e) {
    message = `Not saved yet (${e.message})`;
  }
  busy = false;
  await draw(message);
}
$('setup').onsubmit = async event => {
  event.preventDefault();
  const url = $('url').value.trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return say('That is not an Apps Script /exec URL');
  await run('config', 'readwrite', s => s.put({ url, secret: $('secret').value.trim() }, 'setup'));
  $('setup').reset();
  await sync();
};
$('add').onclick = async () => {
  await run('entries', 'readwrite', s => s.put({ id: crypto.randomUUID(), at: new Date().toISOString(), sent: false }));
  await draw();
  await sync();
};
$('sync').onclick = sync;
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());
navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();
sync();

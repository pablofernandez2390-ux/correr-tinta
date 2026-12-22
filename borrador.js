'use strict';
/* Copia automática del trabajo en curso. Guarda una sola: la última. */
const Borrador = (() => {
  const abrir = () => new Promise((ok, mal) => { const r = indexedDB.open('correr-tinta', 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  async function hacer(modo, fn) {
    const db = await abrir();
    try { return await new Promise((ok, mal) => { const t = db.transaction('b', modo), q = fn(t.objectStore('b')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => mal(t.error); }); }
    finally { db.close(); }
  }
  return {
    /* La original solo se manda la primera vez, porque no cambia */
    guardar: ({ original, ...d }) => hacer('readwrite', s => { if (original) s.put(original, 'original'); return s.put(d, 'trabajo'); }),
    async leer() {
      try { const d = await hacer('readonly', s => s.get('trabajo')), o = d && await hacer('readonly', s => s.get('original')); return d && o ? { ...d, original: o } : null; } catch (e) { return null; }
    },
    async borrar() { try { await hacer('readwrite', s => s.clear()); } catch (e) { /* nada */ } }
  };
})();

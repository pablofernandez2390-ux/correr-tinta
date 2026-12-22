'use strict';
/* Puente con Android. En el navegador no hace nada: solo se usa dentro del APK. */
const Nativo = (() => {
  const C = window.Capacitor, es = !!(C && C.isNativePlatform && C.isNativePlatform());
  const plug = n => es && C.Plugins && C.Plugins[n] || null;
  const PARTE = 900000;   // múltiplo de 3, para que cada parte en base64 quede completa
  const b64 = b => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => mal(r.error); r.readAsDataURL(b); });
  async function enPartes(blob, fn) { for (let i = 0; i < blob.size; i += PARTE) await fn(await b64(blob.slice(i, i + PARTE)), i === 0); }
  async function compartir(blob, nombre) {
    const F = plug('Filesystem'), S = plug('Share');
    if (!F || !S) throw new Error('Esta versión no puede compartir.');
    await enPartes(blob, (data, primera) => F[primera ? 'writeFile' : 'appendFile']({ path: nombre, data, directory: 'CACHE' }));
    const { uri } = await F.getUri({ path: nombre, directory: 'CACHE' });
    try { await S.share({ files: [uri] }); return true; } catch (e) { if (/cancel/i.test((e && e.message) || '')) return false; throw e; }
  }
  /* Devuelve 'galeria', 'compartida' o '' (cancelado) */
  async function guardar(blob, nombre) {
    const G = plug('Galeria');
    if (G) {
      try {
        await G.abrir({ nombre, mime: blob.type });
        await enPartes(blob, base64 => G.parte({ base64 }));
        await G.cerrar(); return 'galeria';
      } catch (e) { /* Android viejo o sin la parte nativa: se ofrece el menú Compartir */ }
    }
    return await compartir(blob, nombre) ? 'compartida' : '';
  }
  /* Imagen que otra app mandó con Compartir o Editar. Devuelve un archivo, o null si no hay ninguna. */
  async function recibir() {
    const G = plug('Galeria'); if (!G) return null;
    const { nombre } = await G.tomar(); if (!nombre) return null;
    const partes = [];
    for (;;) {
      const { base64 } = await G.leer(); if (!base64) break;
      const t = atob(base64), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
      partes.push(b);
    }
    return new File(partes, nombre);
  }
  return { es, plug, guardar, compartir, recibir };
})();

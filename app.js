'use strict';
const $ = s => document.querySelector(s);
const zona = $('#zona'), cv = $('#lienzo'), cx = cv.getContext('2d', { willReadFrequently: true }), aro = $('#aro');
let img = null, nombre = 'imagen', sinGuardar = false;
let esc = 1, ox = 0, oy = 0;         // vista: escala y posición
let herr = 'dedo';
const aj = { dedo: { tam: 70, fza: 60 }, deformar: { tam: 120, fza: 60 }, restaurar: { tam: 80, fza: 60 } };
const EXPL = { dedo: 'Arrastra el color como tinta fresca y lo va mezclando.', deformar: 'Empuja la imagen como si fuera de goma, sin mezclar los colores.', restaurar: 'Devuelve la imagen original donde pases el dedo.' };

/* ---- Avisos y menús ---- */
let tT; function avisar(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), 2600); }
function hoja(titulo, texto, ops) {
  return new Promise(ok => {
    const d = $('#dlg'); d.innerHTML = '<h2></h2>' + (texto ? '<p></p>' : '') + '<div class="lista"></div>';
    d.querySelector('h2').textContent = titulo; if (texto) d.querySelector('p').textContent = texto;
    let val = null;
    for (const [t, v, pri] of ops) { const b = document.createElement('button'); b.className = 'btn' + (pri ? ' primario' : ''); b.textContent = t; b.onclick = () => { val = v; d.close(); }; d.lastChild.append(b); }
    d.onclose = () => ok(val); d.showModal();
  });
}

/* ---- Abrir ---- */
async function abrirArchivo(f) {
  let bmp;
  try { bmp = await createImageBitmap(f); } catch (e) { await hoja('No se pudo abrir', 'Ese archivo no es una imagen que el navegador pueda leer. Probá con JPG, PNG o WebP.', [['Entendido', 1, 1]]); return; }
  const mayor = Math.max(bmp.width, bmp.height);
  let k = 1;
  const max = Math.min(1, 4096 / mayor, Math.sqrt(12.6e6 / (bmp.width * bmp.height)));
  if (mayor > 2400) {
    const w = Math.round(bmp.width * max), h = Math.round(bmp.height * max), g = 2000 / mayor;
    k = await hoja('Imagen grande', 'Mide ' + bmp.width + ' × ' + bmp.height + ' píxeles. ¿Cómo querés trabajarla?', [
      ['Más fluida: ' + Math.round(bmp.width * g) + ' × ' + Math.round(bmp.height * g), g, 1],
      [(max === 1 ? 'Tamaño completo: ' : 'Lo más grande posible: ') + w + ' × ' + h, max], ['Cancelar', null]]);
    if (!k) return;
  }
  nombre = (f.name || 'imagen').replace(/\.[^.]+$/, '') || 'imagen';
  poner(bmp, Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
}
function poner(fuente, w, h, original) {
  cv.width = w; cv.height = h; cx.imageSmoothingQuality = 'high'; cx.drawImage(fuente, 0, 0, w, h);
  img = cx.getImageData(0, 0, w, h); 
  let ini = null;
  if (original) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(original, 0, 0, w, h); ini = g.getImageData(0, 0, w, h).data; }
  Motor.cargar(img.data, w, h, ini); trabajo++; clearTimeout(autoT); origGuardado = false;
  cv.hidden = false; $('#inicio').hidden = true; $('#panel').hidden = false; document.body.classList.remove('vacio');
  sinGuardar = false; botones(); encuadrar();
}
function ejemplo() {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 1500; const g = c.getContext('2d');
  g.fillStyle = '#efe6d2'; g.fillRect(0, 0, 1200, 1500);
  ['#1f4f8b', '#d8452e', '#f0b429', '#25725b', '#15171c'].forEach((q, i) => { g.fillStyle = q; g.fillRect(110 + i * 200, 120, 160, 760); });
  g.fillStyle = '#15171c'; g.font = '900 250px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('TINTA', 600, 1140, 1000);
  g.lineWidth = 6; g.strokeStyle = '#1f4f8b'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(110, 1230 + i * 36); g.lineTo(1090, 1230 + i * 36); g.stroke(); }
  nombre = 'ejemplo'; poner(c, 1200, 1500);
}
/* ¿Se puede reemplazar lo que hay? Pregunta si se perdería un trabajo, el abierto o el recuperado. */
async function puedeReemplazar() {
  if (img ? !sinGuardar : !pendiente) return true;
  const r = await hoja('Tenés cambios sin guardar', 'Si abrís otra imagen, se pierden los de «' + (img ? nombre : pendiente.nombre) + '».', [['Seguir con ese trabajo', 'seguir', 1], ['Abrir la otra y perderlos', 'otra'], ['Cancelar', null]]);
  if (r === 'seguir' && !img) await retomar();
  return r === 'otra';
}
async function elegir() { if (await puedeReemplazar()) $('#file').click(); }

/* ---- Guardado automático, por si Android cierra la app ---- */
let pendiente = null, trabajo = 0, autoT = 0, origGuardado = false;
const aPng = c => new Promise(ok => c.toBlob(ok, 'image/png'));
function programar() { clearTimeout(autoT); if (sinGuardar) autoT = setTimeout(autoguardar, 900); }
async function autoguardar() {
  if (!img || !sinGuardar) return;
  if (Motor.activo || viendo) { programar(); return; }
  const t = trabajo;
  try {
    let c = null;
    if (!origGuardado) { c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').putImageData(new ImageData(Motor.original, cv.width, cv.height), 0, 0); }
    const d = { nombre, w: cv.width, h: cv.height };
    [d.imagen, d.original] = await Promise.all([aPng(cv), c && aPng(c)]);
    if (t !== trabajo || !sinGuardar || !d.imagen || (c && !d.original)) return;   // mientras tanto se guardó o se abrió otra
    await Borrador.guardar(d); origGuardado = true;
  } catch (e) { /* sin espacio o sin permiso: se sigue sin copia automática */ }
}
function yaGuardado() { sinGuardar = false; clearTimeout(autoT); origGuardado = false; Borrador.borrar(); }
async function retomar() {
  const d = pendiente; if (!d) return;
  try {
    const [a, b] = await Promise.all([createImageBitmap(d.imagen), createImageBitmap(d.original)]);
    nombre = d.nombre; pendiente = null; poner(a, d.w, d.h, b); sinGuardar = true; origGuardado = true; avisar('Trabajo recuperado');
  } catch (e) { pendiente = null; $('#seguir').hidden = true; Borrador.borrar(); hoja('No se pudo recuperar', 'La copia automática no se pudo leer.', [['Entendido', 1, 1]]); }
}
$('#seguir').onclick = retomar;
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(autoT); autoguardar(); } });

/* ---- Imagen que llega desde otra app ---- */
async function recibir() {
  let f; try { f = await Nativo.recibir(); } catch (e) { hoja('No se pudo abrir', String((e && e.message) || e), [['Entendido', 1, 1]]); return; }
  if (!f) return;
  if ($('#dlg').open) { $('#dlg').close(); await new Promise(r => setTimeout(r, 60)); }
  if (img) finYa();
  if (await puedeReemplazar()) abrirArchivo(f);
}
$('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) abrirArchivo(f); };
$('#abrir').onclick = elegir; $('#ejemplo').onclick = async () => { if (await puedeReemplazar()) ejemplo(); };

/* ---- Vista ---- */
function aplicar() { cv.style.transform = `translate(${ox}px,${oy}px) scale(${esc})`; cv.style.imageRendering = esc > 3 ? 'pixelated' : 'auto'; }
const minEsc = () => Math.min(zona.clientWidth / cv.width, zona.clientHeight / cv.height) * 0.5;
function encuadrar() {
  esc = Math.min((zona.clientWidth - 16) / cv.width, (zona.clientHeight - 16) / cv.height);
  ox = (zona.clientWidth - cv.width * esc) / 2; oy = (zona.clientHeight - cv.height * esc) / 2; aplicar();
}
function sujetar() {   // que la imagen nunca se pierda de la pantalla
  const m = 60; ox = Math.min(zona.clientWidth - m, Math.max(m - cv.width * esc, ox)); oy = Math.min(zona.clientHeight - m, Math.max(m - cv.height * esc, oy));
}
function zoomEn(x, y, k) { const n = Math.min(24, Math.max(minEsc(), esc * k)); ox = x - (x - ox) * n / esc; oy = y - (y - oy) * n / esc; esc = n; sujetar(); aplicar(); }
$('#encuadrar').onclick = encuadrar;
new ResizeObserver(() => { if (img) encuadrar(); }).observe(zona);

/* ---- Dibujo ---- */
const dib = r => { if (r) cx.putImageData(img, 0, 0, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); };
let cola = [], cuadro = 0, cerrar = false;
function ciclo() {
  cuadro = 0;
  const t0 = performance.now();
  while (cola.length && Motor.activo) {
    if (Motor.avanzar(cola[0][0], cola[0][1])) cola.shift();
    if (performance.now() - t0 > 14) break;
  }
  dib(Motor.cambios());
  if (cola.length && Motor.activo) pedir(); else if (cerrar) finTrazo();
}
const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(ciclo); };
function finTrazo() { cerrar = false; const r = Motor.terminar(); if (r) { dib(r); sinGuardar = true; programar(); } botones(); }
function finYa() {   // termina en el acto un trazo que quedó procesándose
  if (!Motor.activo) return;
  while (cola.length) if (Motor.avanzar(cola[0][0], cola[0][1])) cola.shift();
  dib(Motor.cambios()); finTrazo();
}
function botones() { $('#deshacer').disabled = !Motor.puedeDeshacer; $('#rehacer').disabled = !Motor.puedeRehacer; }

/* ---- Dedos y mouse: uno pinta, dos mueven y acercan ---- */
const ptr = new Map(); let modo = null, prev = null, espacio = false, recorrido = 0;
const pos = e => { const b = zona.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
const aImg = p => [(p[0] - ox) / esc, (p[1] - oy) / esc];
function ponerAro(p) { const d = aj[herr].tam; aro.hidden = false; aro.style.width = aro.style.height = d + 'px'; aro.style.transform = `translate(${p[0] - d / 2}px,${p[1] - d / 2}px)`; }
zona.addEventListener('pointerdown', e => {
  if (!img || e.target.closest('button')) return;
  e.preventDefault(); try { zona.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
  const p = pos(e); ptr.set(e.pointerId, p);
  if (ptr.size === 1) {
    if (e.button === 1 || espacio) { modo = 'mover'; prev = p; return; }
    if (e.button !== 0) return;
    finYa(); modo = 'pintar'; recorrido = 0; cola = [];
    const q = aImg(p), a = aj[herr]; Motor.empezar(herr, q[0], q[1], a.tam / 2 / esc, a.fza / 100);
    ponerAro(p); pedir();
  } else if (ptr.size === 2) {
    if (modo === 'pintar') { cola = []; if (recorrido < 24) dib(Motor.cancelar()); else finYa(); }   // el segundo dedo: era para acercar, no para pintar
    modo = 'pellizco'; prev = null; aro.hidden = true;
  }
});
zona.addEventListener('pointermove', e => {
  if (!img) return;
  const p = pos(e);
  if (!ptr.has(e.pointerId)) { if (e.pointerType === 'mouse') ponerAro(p); return; }
  const ant = ptr.get(e.pointerId); ptr.set(e.pointerId, p);
  if (modo === 'pintar') {
    recorrido += Math.hypot(p[0] - ant[0], p[1] - ant[1]);
    const ev = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const c of ev.length ? ev : [e]) cola.push(aImg(pos(c)));
    ponerAro(p); pedir();
  } else if (modo === 'mover') { ox += p[0] - prev[0]; oy += p[1] - prev[1]; prev = p; sujetar(); aplicar(); }
  else if (modo === 'pellizco' && ptr.size >= 2) {
    const [a, b] = [...ptr.values()], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (prev) { ox += c[0] - prev.c[0]; oy += c[1] - prev.c[1]; zoomEn(c[0], c[1], d / Math.max(1, prev.d)); }
    prev = { c, d };
  }
});
function soltar(e) {
  if (!ptr.delete(e.pointerId)) return;
  if (modo === 'pintar') { cerrar = true; pedir(); }
  if (e.pointerType !== 'mouse') aro.hidden = true;
  if (modo === 'pellizco' && ptr.size) { prev = null; return; }   // no pinta hasta levantar los dos dedos
  if (!ptr.size) modo = null;
}
zona.addEventListener('pointerup', soltar); zona.addEventListener('pointercancel', soltar);
zona.addEventListener('pointerleave', e => { if (!ptr.size) aro.hidden = true; });
zona.addEventListener('wheel', e => { if (!img) return; e.preventDefault(); if (modo === 'pintar') return; const p = pos(e); zoomEn(p[0], p[1], Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

/* ---- Controles ---- */
function elegirHerr(h) {
  herr = h; document.querySelectorAll('[data-h]').forEach(b => b.setAttribute('aria-pressed', b.dataset.h === h));
  $('#tam').value = aj[h].tam; $('#fza').value = aj[h].fza; $('#explica').textContent = EXPL[h]; numeros();
}
function numeros() { $('#tamO').textContent = aj[herr].tam; $('#fzaO').textContent = aj[herr].fza + '%'; }
document.querySelectorAll('[data-h]').forEach(b => { b.onclick = () => elegirHerr(b.dataset.h); });
let aroT;
$('#tam').oninput = e => { aj[herr].tam = +e.target.value; numeros(); if (img) { ponerAro([zona.clientWidth / 2, zona.clientHeight / 2]); clearTimeout(aroT); aroT = setTimeout(() => { if (!ptr.size) aro.hidden = true; }, 900); } };
$('#fza').oninput = e => { aj[herr].fza = +e.target.value; numeros(); };
$('#deshacer').onclick = () => { finYa(); dib(Motor.deshacer()); sinGuardar = true; programar(); botones(); };
$('#rehacer').onclick = () => { dib(Motor.rehacer()); sinGuardar = true; programar(); botones(); };
const cmp = $('#comparar'); let viendo = false;
cmp.onclick = () => {
  if (!img) return; finYa(); viendo = !viendo;
  if (viendo) { cx.putImageData(new ImageData(Motor.original, cv.width, cv.height), 0, 0); } else cx.putImageData(img, 0, 0);
  cmp.textContent = viendo ? 'Ver editada' : 'Ver original';
};
document.addEventListener('pointerdown', e => { if (viendo && e.target !== cmp) cmp.onclick(); }, true);
addEventListener('keydown', e => {
  if (e.code === 'Space' && !e.target.closest('button,input')) { espacio = true; e.preventDefault(); }
  if (!img || $('#dlg').open) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('#rehacer') : $('#deshacer')).click(); }
});
addEventListener('keyup', e => { if (e.code === 'Space') espacio = false; });

/* ---- Guardar ---- */
async function guardar() {
  finYa(); if (viendo) cmp.onclick();
  const ops = [['PNG, sin pérdida de calidad', 'png', 1], ['JPG, pesa menos', 'jpg']];
  if (navigator.canShare || Nativo.es) ops.push(['Compartir…', 'share']);
  const v = await hoja('Guardar imagen', cv.width + ' × ' + cv.height + ' píxeles', [...ops, ['Cancelar', null]]);
  if (!v) return;
  const jpg = v === 'jpg'; let c = cv;
  if (jpg && !Motor.opaca) { c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0); }
  const blob = await new Promise(ok => c.toBlob(ok, jpg ? 'image/jpeg' : 'image/png', 0.94));
  if (!blob) { avisar('No se pudo crear el archivo'); return; }
  const n = nombre + '-tinta.' + (jpg ? 'jpg' : 'png');
  if (Nativo.es) {
    avisar('Guardando…');
    try {
      const r = v === 'share' ? (await Nativo.compartir(blob, n) ? 'compartida' : '') : await Nativo.guardar(blob, n);
      if (r) { yaGuardado(); avisar(r === 'galeria' ? 'Guardada en la galería' : 'Listo'); } else avisar('No se guardó');
    } catch (e) { hoja('No se pudo guardar', String((e && e.message) || e), [['Entendido', 1, 1]]); }
    return;
  }
  if (v === 'share') {
    const f = new File([blob], n, { type: blob.type });
    if (navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); yaGuardado(); } catch (e) { if (e.name !== 'AbortError') avisar('No se pudo compartir'); } return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  yaGuardado(); avisar('Guardada en Descargas');
}
$('#guardar').onclick = guardar;
let instalar = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; });
$('#menu').onclick = async () => {
  const v = await hoja('Opciones', '', [['Abrir una imagen', 'a'], ...(img ? [['Guardar o compartir', 'g']] : []), ['Cómo se usa', 'c'], ...(instalar ? [['Instalar como app', 'i']] : []), ['Cerrar', null]]);
  if (v === 'a') elegir(); if (v === 'g') guardar(); if (v === 'i') { instalar.prompt(); instalar = null; }
  if (v === 'c') hoja('Cómo se usa', 'Con un dedo pintás. Con dos dedos acercás y movés la imagen. El pincel mide siempre lo mismo en pantalla: para trabajar un detalle, acercá la imagen. En computadora: rueda para acercar, barra espaciadora y arrastrar para mover, Ctrl+Z para deshacer.', [['Entendido', 1, 1]]);
};
addEventListener('beforeunload', e => { if (sinGuardar) e.preventDefault(); });
document.body.classList.add('vacio'); elegirHerr('dedo');
/* Botón Atrás de Android: cierra el menú abierto o avisa si hay cambios sin guardar */
const App = Nativo.plug('App');
if (App) App.addListener('backButton', async () => {
  if ($('#dlg').open) { $('#dlg').close(); return; }
  if (sinGuardar && !await hoja('Tenés cambios sin guardar', 'Si salís, se pierden.', [['Seguir editando', 0, 1], ['Salir sin guardar', 1]])) return;
  if (sinGuardar) { sinGuardar = false; clearTimeout(autoT); trabajo++; await Borrador.borrar(); }
  App.exitApp();
});
/* Al arrancar: primero mira si quedó un trabajo a medias y después si otra app mandó una imagen */
(async () => {
  pendiente = await Borrador.leer();
  if (pendiente && !img) { const b = $('#seguir'); b.textContent = 'Seguir con «' + pendiente.nombre + '»'; b.hidden = false; $('#abrir').classList.remove('primario'); }
  const G = Nativo.plug('Galeria');
  if (G) { G.addListener('recibida', recibir); recibir(); }
})();
if (!Nativo.es && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

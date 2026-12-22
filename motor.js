'use strict';
/* Motor de los pinceles. Trabaja directo sobre los píxeles.
   px   = imagen que se ve      src = imagen al empezar el trazo      orig = imagen abierta
   Deformar guarda un "mapa de corrimiento" (dx,dy) por trazo: la imagen se vuelve a leer una sola vez
   al terminar, así no pierde nitidez aunque muevas mucho el dedo. */
const Motor = (() => {
  let W = 0, H = 0, px, src, orig, dx, dy, opaca = true;
  let trazo = null, tA = new Float32Array(0), tB = new Float32Array(0), tinta = new Float32Array(0);
  let mascara = null, mascaraR = -1, mascaraT = '';
  const hechos = [], rehechos = [];
  const TOPE = 220e6;

  function cargar(datos, w, h, inicial) {   // inicial: la imagen original, si se retoma un trabajo
    W = w; H = h; px = datos;
    src = new Uint8ClampedArray(px); orig = inicial || new Uint8ClampedArray(px);
    dx = dy = null;
    opaca = true;
    for (let i = 3; i < px.length; i += 4) if (px[i] !== 255 || orig[i] !== 255) { opaca = false; break; }
    hechos.length = rehechos.length = 0; trazo = null;
  }
  const vacio = () => ({ x0: W, y0: H, x1: 0, y1: 0 });
  function unir(r, x0, y0, x1, y1) { if (x0 < r.x0) r.x0 = x0; if (y0 < r.y0) r.y0 = y0; if (x1 > r.x1) r.x1 = x1; if (y1 > r.y1) r.y1 = y1; }
  function caja(cx, cy, r) { return [Math.max(0, Math.floor(cx - r)), Math.max(0, Math.floor(cy - r)), Math.min(W, Math.ceil(cx + r) + 1), Math.min(H, Math.ceil(cy + r) + 1)]; }
  function recorte(a, r) {
    const w = r.x1 - r.x0, h = r.y1 - r.y0, o = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) { const p = ((r.y0 + y) * W + r.x0) * 4; o.set(a.subarray(p, p + w * 4), y * w * 4); }
    return o;
  }
  function pegar(a, r, d) {
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    for (let y = 0; y < h; y++) a.set(d.subarray(y * w * 4, (y + 1) * w * 4), ((r.y0 + y) * W + r.x0) * 4);
  }
  function copiar(de, a, r) {
    for (let y = r.y0; y < r.y1; y++) { const p = (y * W + r.x0) * 4; a.set(de.subarray(p, p + (r.x1 - r.x0) * 4), p); }
  }

  /* ---- Trazo ---- */
  function empezar(tipo, x, y, radio, fuerza) {
    radio = Math.max(1.5, radio);
    trazo = { tipo, x, y, r: radio, f: fuerza, zona: vacio(), sucio: vacio(), primero: true };
    if (tipo === 'deformar' && !dx) { dx = new Float32Array(W * H); dy = new Float32Array(W * H); }
    if (tipo === 'dedo') { trazo.r = Math.round(radio); }   // carga la tinta al empezar a moverse, cuando ya se sabe hacia dónde
    if (tipo === 'restaurar') toqueRestaurar(x, y);
  }
  /* Avanza hacia (x,y) un paso. Devuelve true cuando ya llegó. */
  function avanzar(x, y) {
    const t = trazo, ex = x - t.x, ey = y - t.y, d = Math.hypot(ex, ey);
    const paso = Math.max(1, t.r * (t.tipo === 'deformar' ? 0.22 : t.tipo === 'dedo' ? 0.07 : 0.3));
    if (t.tipo === 'deformar') {
      if (d < 0.05) return true;
      const k = Math.min(1, paso / d);
      toqueDeformar(t.x + ex * k, t.y + ey * k, ex * k, ey * k);
      t.x += ex * k; t.y += ey * k;
      return k === 1;
    }
    if (d < paso) return true;
    if (t.tipo === 'dedo') {
      t.mx = Math.round(ex / d * paso / 3); t.my = Math.round(ey / d * paso / 3);
      if (t.primero) toqueDedo(t.x, t.y);
    }
    t.x += ex * paso / d; t.y += ey * paso / d;
    if (t.tipo === 'dedo') toqueDedo(t.x, t.y); else toqueRestaurar(t.x, t.y);
    return false;
  }

  function toqueDeformar(cx, cy, mx, my) {
    const t = trazo, r = t.r, r2 = r * r, [x0, y0, x1, y1] = caja(cx, cy, r);
    if (x1 <= x0 || y1 <= y0) return;
    // se lee el mapa anterior con margen, porque cada punto mira de dónde viene
    const m = Math.ceil(Math.max(Math.abs(mx), Math.abs(my))) + 2;
    const ax = Math.max(0, x0 - m), ay = Math.max(0, y0 - m), bx = Math.min(W, x1 + m), by = Math.min(H, y1 + m), aw = bx - ax, ah = by - ay;
    if (tA.length < aw * ah) { tA = new Float32Array(aw * ah); tB = new Float32Array(aw * ah); }
    for (let y = ay; y < by; y++) { const p = y * W; tA.set(dx.subarray(p + ax, p + bx), (y - ay) * aw); tB.set(dy.subarray(p + ax, p + bx), (y - ay) * aw); }
    const mxx = aw - 1.001, myy = ah - 1.001;
    for (let y = y0; y < y1; y++) {
      const vy = y - cy;
      for (let x = x0, i = y * W + x0; x < x1; x++, i++) {
        const vx = x - cx, u = (vx * vx + vy * vy) / r2;
        if (u >= 1) continue;
        const w = (1 - u) * (1 - u) * t.f, sx = w * mx, sy = w * my;
        let qx = x - sx - ax, qy = y - sy - ay;
        qx = qx < 0 ? 0 : qx > mxx ? mxx : qx; qy = qy < 0 ? 0 : qy > myy ? myy : qy;
        const ix = qx | 0, iy = qy | 0, fx = qx - ix, fy = qy - iy, k = iy * aw + ix;
        const kx = ix + 1 < aw ? 1 : 0, ky = iy + 1 < ah ? aw : 0;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
        dx[i] = tA[k] * a + tA[k + kx] * b + tA[k + ky] * c + tA[k + kx + ky] * d - sx;
        dy[i] = tB[k] * a + tB[k + kx] * b + tB[k + ky] * c + tB[k + kx + ky] * d - sy;
      }
    }
    unir(t.sucio, x0, y0, x1, y1); unir(t.zona, x0, y0, x1, y1);
  }
  function pintarMapa(r, e = 1) {   // rápido (bilineal), mientras se arrastra. Con e = 2 calcula uno de cada cuatro puntos
    for (let y = r.y0; y < r.y1; y += e) for (let x = r.x0, i = y * W + r.x0; x < r.x1; x += e, i += e) {
      const a = dx[i], b = dy[i];
      if (a === 0 && b === 0) continue;
      let qx = x + a, qy = y + b;
      qx = qx < 0 ? 0 : qx > W - 1 ? W - 1 : qx; qy = qy < 0 ? 0 : qy > H - 1 ? H - 1 : qy;
      const ix = qx | 0, iy = qy | 0, fx = qx - ix, fy = qy - iy;
      const p = (iy * W + ix) * 4, kx = ix + 1 < W ? 4 : 0, ky = iy + 1 < H ? W * 4 : 0, o = i * 4;
      let A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, D = fx * fy;
      if (!opaca) {
        A *= src[p + 3]; B *= src[p + kx + 3]; C *= src[p + ky + 3]; D *= src[p + kx + ky + 3];
        const s = A + B + C + D; px[o + 3] = s;
        if (s > 0) { A /= s; B /= s; C /= s; D /= s; }
      }
      px[o] = src[p] * A + src[p + kx] * B + src[p + ky] * C + src[p + kx + ky] * D;
      px[o + 1] = src[p + 1] * A + src[p + kx + 1] * B + src[p + ky + 1] * C + src[p + kx + ky + 1] * D;
      px[o + 2] = src[p + 2] * A + src[p + kx + 2] * B + src[p + ky + 2] * C + src[p + kx + ky + 2] * D;
      if (e === 2) for (let q = 1; q < 4; q++) {
        const xx = q & 1, yy = q >> 1; if (x + xx >= r.x1 || y + yy >= r.y1) continue;
        const j = i + xx + yy * W; if (dx[j] === 0 && dy[j] === 0) continue;
        px[j * 4] = px[o]; px[j * 4 + 1] = px[o + 1]; px[j * 4 + 2] = px[o + 2]; px[j * 4 + 3] = px[o + 3];
      }
    }
  }
  const wx = new Float32Array(4), wy = new Float32Array(4);
  function pesos(w, f) {   // Catmull-Rom: conserva la nitidez
    w[0] = ((-0.5 * f + 1) * f - 0.5) * f; w[1] = (1.5 * f - 2.5) * f * f + 1;
    w[2] = ((-1.5 * f + 2) * f + 0.5) * f; w[3] = (0.5 * f - 0.5) * f * f;
  }
  function pintarFino(r) {   // al soltar el dedo
    for (let y = r.y0; y < r.y1; y++) for (let x = r.x0, i = y * W + r.x0; x < r.x1; x++, i++) {
      const a = dx[i], b = dy[i];
      if (a === 0 && b === 0) continue;
      let qx = x + a, qy = y + b;
      qx = qx < 0 ? 0 : qx > W - 1 ? W - 1 : qx; qy = qy < 0 ? 0 : qy > H - 1 ? H - 1 : qy;
      const ix = qx | 0, iy = qy | 0; pesos(wx, qx - ix); pesos(wy, qy - iy);
      let R = 0, G = 0, B = 0, S = 0;
      for (let j = 0; j < 4; j++) {
        let yy = iy + j - 1; yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
        for (let k = 0; k < 4; k++) {
          let xx = ix + k - 1; xx = xx < 0 ? 0 : xx >= W ? W - 1 : xx;
          const p = (yy * W + xx) * 4; let w = wx[k] * wy[j];
          if (!opaca) w *= src[p + 3];
          R += src[p] * w; G += src[p + 1] * w; B += src[p + 2] * w; S += w;
        }
      }
      const o = i * 4;
      if (opaca) { px[o] = R; px[o + 1] = G; px[o + 2] = B; }
      else { px[o + 3] = S; if (S > 0.5) { px[o] = R / S; px[o + 1] = G / S; px[o + 2] = B / S; } }
    }
  }

  function prepararMascara(r, tipo) {
    if (mascaraR === r && mascaraT === tipo) return;
    const n = 2 * r + 1; mascara = new Float32Array(n * n); mascaraR = r; mascaraT = tipo;
    for (let y = -r, i = 0; y <= r; y++) for (let x = -r; x <= r; x++, i++) {
      const u = Math.hypot(x, y) / (r + 0.5), v = Math.min(1, Math.max(0, (1 - u) / 0.6));
      mascara[i] = v * v * (3 - 2 * v);
    }
  }
  /* Dedo: el pincel lleva una carga de tinta; en cada toque deja parte y levanta la que encuentra. */
  function toqueDedo(cx, cy) {
    const t = trazo, r = t.r, n = 2 * r + 1; cx = Math.round(cx); cy = Math.round(cy);
    prepararMascara(r, 'dedo');
    if (t.primero && tinta.length < n * n * 4) tinta = new Float32Array(n * n * 4);
    const lleva = Math.pow(t.f, 0.7), toma = 1 - lleva, primero = t.primero, mx = t.mx, my = t.my, liso = mx !== 0 || my !== 0;
    for (let j = 0; j < n; j++) {
      const y = cy - r + j, yy = y < 0 ? 0 : y >= H ? H - 1 : y;
      const v = j - r, i0 = r - Math.floor(Math.sqrt(r * r - v * v)), i1 = n - i0;   // solo lo que cae dentro del círculo
      for (let i = i0, m = j * n + i0, q = m * 4; i < i1; i++, m++, q += 4) {
        const w = mascara[m];
        const x = cx - r + i, xx = x < 0 ? 0 : x >= W ? W - 1 : x, p = (yy * W + xx) * 4;
        const a = opaca ? 1 : px[p + 3] / 255, R = px[p] * a, G = px[p + 1] * a, B = px[p + 2] * a;
        let lr = R, lg = G, lb = B, la = a;
        if (liso) {
          let x1 = x + mx, y1 = y + my, x2 = x - mx, y2 = y - my;
          x1 = x1 < 0 ? 0 : x1 >= W ? W - 1 : x1; x2 = x2 < 0 ? 0 : x2 >= W ? W - 1 : x2; y1 = y1 < 0 ? 0 : y1 >= H ? H - 1 : y1; y2 = y2 < 0 ? 0 : y2 >= H ? H - 1 : y2;
          const p1 = (y1 * W + x1) * 4, p2 = (y2 * W + x2) * 4, a1 = opaca ? 1 : px[p1 + 3] / 255, a2 = opaca ? 1 : px[p2 + 3] / 255;
          lr = (R + px[p1] * a1 + px[p2] * a2) / 3; lg = (G + px[p1 + 1] * a1 + px[p2 + 1] * a2) / 3; lb = (B + px[p1 + 2] * a1 + px[p2 + 2] * a2) / 3; la = (a + a1 + a2) / 3;
        }
        if (primero) { tinta[q] = lr; tinta[q + 1] = lg; tinta[q + 2] = lb; tinta[q + 3] = la; continue; }
        const tr = tinta[q] = tinta[q] * lleva + lr * toma, tg = tinta[q + 1] = tinta[q + 1] * lleva + lg * toma, tb = tinta[q + 2] = tinta[q + 2] * lleva + lb * toma, ta = tinta[q + 3] = tinta[q + 3] * lleva + la * toma;
        if (x !== xx || y !== yy) continue;
        if (opaca) { px[p] = R + (tr - R) * w; px[p + 1] = G + (tg - G) * w; px[p + 2] = B + (tb - B) * w; }
        else {
          const na = a + (ta - a) * w; px[p + 3] = na * 255;
          if (na > 0.002) { px[p] = (R + (tr - R) * w) / na; px[p + 1] = (G + (tg - G) * w) / na; px[p + 2] = (B + (tb - B) * w) / na; }
        }
      }
    }
    t.primero = false;
    if (!primero) { const [x0, y0, x1, y1] = caja(cx, cy, r); if (x1 > x0 && y1 > y0) { unir(t.sucio, x0, y0, x1, y1); unir(t.zona, x0, y0, x1, y1); } }
  }
  function acercar(i, meta, v) {
    const d = meta - px[i]; if (!d || v <= 0) return;
    const e = d * v; px[i] += Math.abs(e) < 1 && v > 0.02 ? Math.sign(d) : e;
  }
  function toqueRestaurar(cx, cy) {
    const t = trazo, r = t.r, [x0, y0, x1, y1] = caja(cx, cy, r), f = t.f * t.f;
    if (x1 <= x0 || y1 <= y0) return;
    for (let y = y0; y < y1; y++) for (let x = x0, p = (y * W + x0) * 4; x < x1; x++, p += 4) {
      const u = Math.hypot(x - cx, y - cy) / r; if (u >= 1) continue;
      let v = Math.min(1, (1 - u) / 0.6); v = v * v * (3 - 2 * v) * f;
      if (opaca) { for (let c = 0; c < 3; c++) acercar(p + c, orig[p + c], v); continue; }
      const a0 = px[p + 3], a1 = orig[p + 3];
      if (a0 === a1 && px[p] === orig[p] && px[p + 1] === orig[p + 1] && px[p + 2] === orig[p + 2]) continue;
      // un punto transparente no tiene color propio: solo aporta color lo que se ve
      const na = a0 + (a1 - a0) * v, k = na > 0 ? a1 * v / na : 1;
      for (let c = 0; c < 3; c++) acercar(p + c, orig[p + c], a1 === 0 ? 0 : k);
      acercar(p + 3, a1, v);
      if (px[p + 3] === 0) px[p] = px[p + 1] = px[p + 2] = 0;
    }
    unir(t.sucio, x0, y0, x1, y1); unir(t.zona, x0, y0, x1, y1);
  }

  /* Zona que cambió desde la última vez (para redibujar solo eso) */
  function cambios() {
    if (!trazo) return null;
    const r = trazo.sucio; if (r.x1 <= r.x0) return null;
    if (trazo.tipo === 'deformar') pintarMapa(r, (r.x1 - r.x0) * (r.y1 - r.y0) > 6e5 ? 2 : 1);
    trazo.sucio = vacio();
    return r;
  }
  function limpiarMapa(r) { for (let y = r.y0; y < r.y1; y++) { dx.fill(0, y * W + r.x0, y * W + r.x1); dy.fill(0, y * W + r.x0, y * W + r.x1); } }
  function terminar() {
    const t = trazo; if (!t) return null;
    const r = t.zona;
    if (r.x1 <= r.x0) { trazo = null; return null; }
    if (t.tipo === 'deformar') { if ((r.x1 - r.x0) * (r.y1 - r.y0) < 4e6) pintarFino(r); else pintarMapa(r); limpiarMapa(r); }
    trazo = null;
    hechos.push({ r, d: recorte(src, r) }); rehechos.length = 0;
    let tot = 0; for (const h of hechos) tot += h.d.length;
    while (tot > TOPE && hechos.length > 1) tot -= hechos.shift().d.length;
    copiar(px, src, r);
    return r;
  }
  function cancelar() {
    const t = trazo; if (!t) return null; trazo = null;
    const r = t.zona; if (r.x1 <= r.x0) return null;
    if (t.tipo === 'deformar') limpiarMapa(r);
    copiar(src, px, r); return r;
  }
  function volver(de, a) {
    const h = de.pop(); if (!h) return null;
    a.push({ r: h.r, d: recorte(px, h.r) });
    pegar(px, h.r, h.d); copiar(px, src, h.r); return h.r;
  }
  return { cargar, empezar, avanzar, cambios, terminar, cancelar,
    deshacer: () => volver(hechos, rehechos), rehacer: () => volver(rehechos, hechos),
    get puedeDeshacer() { return hechos.length > 0; }, get puedeRehacer() { return rehechos.length > 0; },
    get original() { return orig; }, get activo() { return !!trazo; }, get opaca() { return opaca; } };
})();

// Město české scény – 3D vykreslení (Three.js). Zdroj pro public/js/mesto3d.js.
// Sestavení: bash tools/mesto/sestav.sh (esbuild, výsledek se commituje – Cloudflare nic nesestavuje).
// Data připraví public/js/app.js (strankaMesto); tady se jen kreslí. Nic se neposílá na server.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, FogExp2, HemisphereLight, DirectionalLight,
  PlaneGeometry, BoxGeometry, SphereGeometry, BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, InstancedMesh, Object3D, CanvasTexture, RepeatWrapping, SRGBColorSpace, Points,
  PointsMaterial, AdditiveBlending, LineSegments, LineBasicMaterial, Sprite, SpriteMaterial, Raycaster, Vector2,
  ACESFilmicToneMapping, MathUtils,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const ROZESTUP = 3.2, ULICE = 4.5;

// Deterministická náhoda (stejné město při každém načtení se stejnými daty).
function nahoda(seed) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function hashTextu(t) { let h = 2166136261; for (const c of String(t)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return Math.abs(h); }

// Textury oken: zeď s tmavými okny (map) a rozsvícená okna (emissiveMap). Roh dlaždice je vždy zeď (střechy).
function texturyOken(podilSviti, seed) {
  const N = 512, B = 32, r = nahoda(seed);
  const zed = document.createElement("canvas"), svit = document.createElement("canvas");
  zed.width = zed.height = svit.width = svit.height = N;
  const z = zed.getContext("2d"), s = svit.getContext("2d");
  z.fillStyle = "#8a86b8"; z.fillRect(0, 0, N, N);
  s.fillStyle = "#000"; s.fillRect(0, 0, N, N);
  for (let x = 0; x < N; x += B) for (let y = 0; y < N; y += B) {
    z.fillStyle = "#1b1838"; z.fillRect(x + 8, y + 7, 16, 18);
    if (r() < podilSviti) {
      const t = r();
      s.fillStyle = t < 0.12 ? "#7fe0ff" : t < 0.2 ? "#ff8fc0" : t < 0.6 ? "#ffd98a" : "#ffe9b8";
      s.globalAlpha = 0.65 + r() * 0.35;
      s.fillRect(x + 8, y + 7, 16, 18);
      s.globalAlpha = 1;
    }
  }
  const t1 = new CanvasTexture(zed), t2 = new CanvasTexture(svit);
  for (const t of [t1, t2]) { t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; }
  return [t1, t2];
}

function texturaZare() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

function stitek(text, barva) {
  const c = document.createElement("canvas"), x = c.getContext("2d"), f = 44;
  x.font = `600 ${f}px Rubik, system-ui, sans-serif`;
  const w = Math.ceil(x.measureText(text).width) + 56;
  c.width = w; c.height = 80;
  x.font = `600 ${f}px Rubik, system-ui, sans-serif`;
  x.fillStyle = "rgba(14,11,36,.88)"; x.strokeStyle = barva; x.lineWidth = 4;
  x.beginPath(); x.roundRect(2, 2, w - 4, 76, 38); x.fill(); x.stroke();
  x.fillStyle = barva; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, w / 2, 42);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  const sp = new Sprite(new SpriteMaterial({ map: t, depthWrite: false, depthTest: false, transparent: true }));
  sp.renderOrder = 10; // štítek čtvrti je vidět i přes domy
  sp.scale.set(w / 80 * 2.2, 2.2, 1);
  return sp;
}

// Sloučená geometrie všech domů jedné skupiny (svítící / tmavé) – jedno vykreslení na skupinu.
function slozDomy(domy, barvy) {
  const pos = [], nor = [], uv = [], col = [], vlastnik = [];
  const T = 12.8; // jedna dlaždice textury = 12.8 jednotek (16 oken)
  const kvadr = (i, x0, z0, w, d, y0, y1, ou, ov, c) => {
    const x1 = x0 + w, z1 = z0 + d;
    const stena = (a, b, n, delka) => {
      const p = [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]];
      const u0 = ou, u1 = ou + delka / T, v0 = ov + y0 / T, v1 = ov + y1 / T;
      const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); nor.push(...n); uv.push(...q[k]); col.push(...c); }
      vlastnik.push(i, i);
    };
    stena([x0, z1], [x1, z1], [0, 0, 1], w);
    stena([x1, z1], [x1, z0], [1, 0, 0], d);
    stena([x1, z0], [x0, z0], [0, 0, -1], w);
    stena([x0, z0], [x0, z1], [-1, 0, 0], d);
    const p = [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); nor.push(0, 1, 0); uv.push(0.002, 0.002); col.push(c[0] * 0.75, c[1] * 0.75, c[2] * 0.75); }
    vlastnik.push(i, i);
  };
  domy.forEach((d, i) => {
    const r = nahoda(hashTextu(d.jmeno) + 7), c = barvy(d);
    const ou = r(), ov = r(), w = d.w;
    if (d.vyska > 9 && r() < 0.7) {
      const h1 = d.vyska * (0.55 + r() * 0.15), m = w * 0.18;
      kvadr(i, d.x, d.z, w, w, 0, h1, ou, ov, c);
      kvadr(i, d.x + m, d.z + m, w - 2 * m, w - 2 * m, h1, d.vyska, ou + 0.37, ov, c);
    } else kvadr(i, d.x, d.z, w, w, 0, d.vyska, ou, ov, c);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return [g, vlastnik];
}

export function postavMesto(host, data, { onKlik, onNajeti, mobil }) {
  const renderer = new WebGLRenderer({ antialias: !mobil, powerPreference: mobil ? "low-power" : "default" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobil ? 1.5 : 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  host.append(renderer.domElement);
  renderer.domElement.className = "mesto-canvas";

  // Den a noc podle skutečné hodiny v Česku (data.hodina 0–23).
  const h = data.hodina, noc = h >= 19 || h < 6 ? 1 : h >= 10 && h < 16 ? 0 : h < 10 ? 1 - (h - 6) / 4 : (h - 16) / 3;
  const obloha = new Color("#5a5aa8").lerp(new Color("#0a0820"), noc);
  const scene = new Scene();
  scene.background = obloha;
  scene.fog = new FogExp2(obloha, 0.0085);
  scene.add(new HemisphereLight(new Color("#c4beff"), new Color("#2a2050"), 2.4 - noc * 1.1));
  const neon = new DirectionalLight(new Color("#ff7ab8"), 0.55 + noc * 0.4); neon.position.set(60, 25, -40); scene.add(neon);
  const mesic = new DirectionalLight(new Color(noc > 0.5 ? "#c8c4ff" : "#fff1d6"), 1.4 - noc * 0.6);
  mesic.position.set(-40, 80, 30);
  scene.add(mesic);

  // Hvězdy (jen v noci).
  if (noc > 0.3) {
    const r0 = nahoda(77), hv = [];
    for (let i = 0; i < 500; i++) { const u = r0() * Math.PI * 2, v = 0.08 + r0() * 0.9, R = 260; hv.push(Math.cos(u) * Math.cos(v) * R, Math.sin(v) * R, Math.sin(u) * Math.cos(v) * R); }
    const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(hv, 3));
    const m = new PointsMaterial({ color: "#e6dfff", size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.8 * noc, fog: false, depthWrite: false });
    scene.add(new Points(g, m));
  }

  // ---------- Rozložení čtvrtí ----------
  const ctvrti = data.ctvrti, sloupcu = Math.ceil(Math.sqrt(ctvrti.length));
  const strana = Math.min(7, Math.max(3, Math.ceil(Math.sqrt(Math.max(...ctvrti.map((c) => c.domy.length), 1)))));
  const velikost = strana * ROZESTUP + 1.2, krok = velikost + ULICE;
  const radku = Math.ceil(ctvrti.length / sloupcu);
  const sirka = sloupcu * krok - ULICE, hloubka = radku * krok - ULICE;
  const ox = -sirka / 2, oz = -hloubka / 2;
  const domy = [], uklid = [];

  const zem = new Mesh(new PlaneGeometry(sirka + 60, hloubka + 60), new MeshStandardMaterial({ color: "#151230", roughness: 1 }));
  zem.rotation.x = -Math.PI / 2; scene.add(zem); uklid.push(zem.geometry, zem.material);

  const obrysy = [], obrysBarvy = [], pruhy = [];
  ctvrti.forEach((c, i) => {
    const x0 = ox + (i % sloupcu) * krok, z0 = oz + Math.floor(i / sloupcu) * krok, barva = new Color(c.barva);
    const deska = new Mesh(new BoxGeometry(velikost, 0.25, velikost), new MeshStandardMaterial({ color: barva.clone().multiplyScalar(0.12).add(new Color("#14112c")), roughness: 0.9 }));
    deska.position.set(x0 + velikost / 2, 0.125, z0 + velikost / 2); scene.add(deska); uklid.push(deska.geometry, deska.material);
    const y = 0.27, b = [[x0, z0], [x0 + velikost, z0], [x0 + velikost, z0 + velikost], [x0, z0 + velikost]];
    for (let k = 0; k < 4; k++) { const [a1, a2] = b[k], [b1, b2] = b[(k + 1) % 4]; obrysy.push(a1, y, a2, b1, y, b2); obrysBarvy.push(barva.r, barva.g, barva.b, barva.r, barva.g, barva.b); }
    const sp = stitek(c.nazev, c.barva); sp.position.set(x0 + velikost / 2, 1.6, z0 + velikost + 1.2); scene.add(sp); uklid.push(sp.material.map, sp.material);
    // Domy: největší doprostřed (spirála od středu čtvrti).
    // Každá čtvrť si domy rozprostře po celé ploše (méně domů = větší rozestupy).
    const n = Math.min(c.domy.length, strana * strana), st = Math.max(2, Math.ceil(Math.sqrt(n))), roz = (velikost - 1.2) / st;
    const pozice = [];
    for (let a = 0; a < st; a++) for (let bb = 0; bb < st; bb++) pozice.push([a, bb, Math.hypot(a - (st - 1) / 2, bb - (st - 1) / 2)]);
    pozice.sort((p, q) => p[2] - q[2]);
    c.domy.slice(0, n).forEach((d, j) => {
      const [a, bb] = pozice[j], w = Math.min(roz * 0.72, d.zivy ? 2.3 : 2);
      domy.push({ ...d, w, x: x0 + 0.6 + a * roz + (roz - w) / 2, z: z0 + 0.6 + bb * roz + (roz - w) / 2, barva: c.barva, ctvrt: c });
    });
  });
  // Ulice: přerušované čáry uprostřed mezer mezi čtvrtěmi.
  for (let i = 1; i < sloupcu; i++) { const x = ox + i * krok - ULICE / 2; for (let z = oz - 4; z < oz + hloubka + 4; z += 2) pruhy.push(x, 0.03, z, x, 0.03, z + 0.9); }
  for (let i = 1; i < radku; i++) { const z = oz + i * krok - ULICE / 2; for (let x = ox - 4; x < ox + sirka + 4; x += 2) pruhy.push(x, 0.03, z, x + 0.9, 0.03, z); }
  const gO = new BufferGeometry(); gO.setAttribute("position", new Float32BufferAttribute(obrysy, 3)); gO.setAttribute("color", new Float32BufferAttribute(obrysBarvy, 3));
  const mO = new LineBasicMaterial({ vertexColors: true }); scene.add(new LineSegments(gO, mO)); uklid.push(gO, mO);
  const gP = new BufferGeometry(); gP.setAttribute("position", new Float32BufferAttribute(pruhy, 3));
  const mP = new LineBasicMaterial({ color: "#f3d36b", transparent: true, opacity: 0.35 }); scene.add(new LineSegments(gP, mP)); uklid.push(gP, mP);

  // ---------- Domy ----------
  const [zedSviti, oknaSviti] = texturyOken(0.72, 11), [zedTma, oknaTma] = texturyOken(0.05, 29);
  const ziveDomy = domy.filter((d) => d.zivy), tmaveDomy = domy.filter((d) => !d.zivy);
  const barvaDomu = (d) => { const c = new Color(d.zivy ? "#b3a9ff" : "#6a64b8").lerp(new Color(d.barva), d.zivy ? 0.2 : 0.08); return [c.r, c.g, c.b]; };
  const sit = [];
  for (const [skupina, zed, okna, intenzita] of [[ziveDomy, zedSviti, oknaSviti, 0.9 + noc * 1.4], [tmaveDomy, zedTma, oknaTma, 0.5 + noc * 0.8]]) {
    if (!skupina.length) continue;
    const [g, vlastnik] = slozDomy(skupina, barvaDomu);
    const m = new MeshStandardMaterial({ map: zed, emissiveMap: okna, emissive: new Color("#ffffff"), emissiveIntensity: intenzita, vertexColors: true, roughness: 0.75, metalness: 0.15 });
    const mesh = new Mesh(g, m); scene.add(mesh); sit.push({ mesh, vlastnik, skupina });
    uklid.push(g, m);
  }
  uklid.push(zedSviti, oknaSviti, zedTma, oknaTma);

  // ---------- Majáky na střechách živých + světlo pod nimi ----------
  const zare = texturaZare(); uklid.push(zare);
  const majak = new InstancedMesh(new SphereGeometry(0.32, 12, 8), new MeshBasicMaterial(), Math.max(1, ziveDomy.length));
  const antena = new InstancedMesh(new BoxGeometry(0.06, 1, 0.06), new MeshBasicMaterial({ color: "#cfc6ff" }), Math.max(1, ziveDomy.length));
  const o = new Object3D(), zP = [], zC = [], pP = [], pC = [];
  ziveDomy.forEach((d, i) => {
    const cx = d.x + d.w / 2, cz = d.z + d.w / 2, vys = 1.2 + Math.min(3, (d.divaci || 0) / 1500);
    o.position.set(cx, d.vyska + vys / 2, cz); o.scale.set(1, vys, 1); o.updateMatrix(); antena.setMatrixAt(i, o.matrix);
    o.position.set(cx, d.vyska + vys, cz); o.scale.set(1, 1, 1); o.updateMatrix(); majak.setMatrixAt(i, o.matrix);
    const c = new Color(d.barva); majak.setColorAt(i, c);
    zP.push(cx, d.vyska + vys, cz); zC.push(c.r, c.g, c.b);
    pP.push(cx, 0.6, cz); pC.push(c.r * 0.85, c.g * 0.85, c.b * 0.85);
  });
  majak.count = antena.count = ziveDomy.length;
  scene.add(majak, antena); uklid.push(majak.geometry, majak.material, antena.geometry, antena.material);
  const bod = (p, c, size, op) => { const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(p, 3)); g.setAttribute("color", new Float32BufferAttribute(c, 3));
    const m = new PointsMaterial({ size, map: zare, vertexColors: true, transparent: true, opacity: op, blending: AdditiveBlending, depthWrite: false });
    const pts = new Points(g, m); scene.add(pts); uklid.push(g, m); return pts; };
  const zareMajaku = ziveDomy.length ? bod(zP, zC, 3.2, 0.9) : null;
  if (ziveDomy.length) bod(pP, pC, 12, 0.35 + noc * 0.35);

  // ---------- Auta (světla) jezdí po ulicích ----------
  const r = nahoda(5), aut = mobil ? 36 : 70, auta = [];
  const trasy = [];
  for (let i = 1; i < sloupcu; i++) trasy.push({ osa: "z", pevna: ox + i * krok - ULICE / 2, od: oz - 6, do: oz + hloubka + 6 });
  for (let i = 1; i < radku; i++) trasy.push({ osa: "x", pevna: oz + i * krok - ULICE / 2, od: ox - 6, do: ox + sirka + 6 });
  if (!trasy.length) trasy.push({ osa: "x", pevna: oz + hloubka + ULICE / 2, od: ox - 6, do: ox + sirka + 6 });
  for (let i = 0; i < aut; i++) { const t = trasy[i % trasy.length]; auta.push({ t, s: t.od + r() * (t.do - t.od), v: (2 + r() * 3) * (r() < 0.5 ? 1 : -1), pruh: r() < 0.5 ? -0.8 : 0.8 }); }
  const aP = new Float32Array(aut * 6), aC = new Float32Array(aut * 6);
  auta.forEach((a, i) => { aC.set([1, 0.95, 0.8], i * 6); aC.set([1, 0.2, 0.3], i * 6 + 3); });
  const gA = new BufferGeometry(); gA.setAttribute("position", new Float32BufferAttribute(aP, 3)); gA.setAttribute("color", new Float32BufferAttribute(aC, 3));
  const mA = new PointsMaterial({ size: 1.1, map: zare, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false });
  scene.add(new Points(gA, mA)); uklid.push(gA, mA);
  const posunAuta = (dt) => {
    const p = gA.attributes.position.array;
    auta.forEach((a, i) => {
      a.s += a.v * dt; if (a.s > a.t.do) a.s = a.t.od; if (a.s < a.t.od) a.s = a.t.do;
      const smer = Math.sign(a.v) * 0.45, kolej = a.t.pevna + (a.v > 0 ? 0.8 : -0.8);
      const [x1, z1, x2, z2] = a.t.osa === "z" ? [kolej, a.s + smer, kolej, a.s - smer] : [a.s + smer, kolej, a.s - smer, kolej];
      p.set([x1, 0.35, z1, x2, 0.35, z2], i * 6);
    });
    gA.attributes.position.needsUpdate = true;
  };

  // ---------- Kamera a ovládání ----------
  const camera = new PerspectiveCamera(42, 1, 0.5, 600);
  const vel = Math.max(sirka, hloubka);
  // Na úzké obrazovce (telefon na výšku) kamera odstoupí, aby bylo vidět celé město.
  const odstup = () => { const k = camera.aspect < 1 ? Math.min(2.1, 0.95 / camera.aspect) : 1; camera.position.set(vel * 0.75 * k, vel * 0.62 * k, vel * 0.9 * k); scene.fog.density = 0.0085 / k; };
  const ovl = new OrbitControls(camera, renderer.domElement);
  ovl.target.set(0, 2, 0);
  ovl.enableDamping = true; ovl.dampingFactor = 0.08;
  ovl.minDistance = 12; ovl.maxDistance = vel * 3.2;
  ovl.maxPolarAngle = 1.32; ovl.minPolarAngle = 0.25;
  ovl.autoRotate = true; ovl.autoRotateSpeed = 0.35;
  ovl.screenSpacePanning = false;
  let pauzaOtaceni;
  ovl.addEventListener("start", () => { ovl.autoRotate = false; clearTimeout(pauzaOtaceni); });
  ovl.addEventListener("end", () => { clearTimeout(pauzaOtaceni); pauzaOtaceni = setTimeout(() => { if (otaceni) ovl.autoRotate = true; }, 9000); });
  let otaceni = true;

  // ---------- Klik a najetí na dům ----------
  const ray = new Raycaster(), mys = new Vector2();
  const najdi = (e) => {
    const b = renderer.domElement.getBoundingClientRect();
    mys.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(mys, camera);
    const hity = ray.intersectObjects(sit.map((s) => s.mesh), false);
    if (!hity.length) return null;
    const s = sit.find((x) => x.mesh === hity[0].object);
    return s.skupina[s.vlastnik[Math.floor(hity[0].faceIndex)]] || null;
  };
  let dolu = null;
  const pd = (e) => { dolu = [e.clientX, e.clientY]; };
  const pu = (e) => {
    if (!dolu || Math.hypot(e.clientX - dolu[0], e.clientY - dolu[1]) > 6) return;
    const d = najdi(e); if (d) onKlik(d, e);
  };
  let posledni = 0;
  const pm = (e) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const ted = performance.now(); if (ted - posledni < 60) return; posledni = ted;
    const d = najdi(e); onNajeti(d, e);
    renderer.domElement.style.cursor = d ? "pointer" : "grab";
  };
  const pl = () => onNajeti(null);
  renderer.domElement.addEventListener("pointerdown", pd);
  renderer.domElement.addEventListener("pointerup", pu);
  renderer.domElement.addEventListener("pointermove", pm);
  renderer.domElement.addEventListener("pointerleave", pl);

  // ---------- Velikost, viditelnost, smyčka ----------
  const zmena = () => {
    const w = host.clientWidth || 300, hh = host.clientHeight || 300;
    renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(zmena); ro.observe(host); zmena(); odstup();
  let videt = true;
  const io = new IntersectionObserver((z) => { videt = z[0].isIntersecting; }); io.observe(host);
  let bezi = true, minule = performance.now(), cas = 0, raf;
  const smycka = (ted) => {
    if (!bezi) return;
    raf = requestAnimationFrame(smycka);
    if (!host.isConnected) { zrus(); return; }
    const dt = Math.min(0.1, (ted - minule) / 1000); minule = ted;
    if (!videt || document.hidden) return; // šetří baterii: nic se nekreslí, když město není vidět
    cas += dt;
    posunAuta(dt);
    if (zareMajaku) zareMajaku.material.opacity = 0.65 + Math.sin(cas * 2.4) * 0.3;
    ovl.update(dt);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(smycka);

  function zrus() {
    if (!bezi) return;
    bezi = false; cancelAnimationFrame(raf); clearTimeout(pauzaOtaceni);
    ro.disconnect(); io.disconnect(); ovl.dispose();
    for (const x of uklid) x.dispose?.();
    renderer.dispose(); renderer.domElement.remove();
  }
  return {
    zrus,
    otaceni(zap) { otaceni = zap; ovl.autoRotate = zap; },
    domu() { odstup(); ovl.target.set(0, 2, 0); },
  };
}

// Pro kontrolu: umí prohlížeč WebGL?
export const _verze = MathUtils ? "three" : "";

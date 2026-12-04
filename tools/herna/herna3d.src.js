// Herna – 3D vrstva Herního pulsu (2026-12-04). Zdroj pro public/js/herna3d.js (sestavení: bash tools/herna/sestav.sh).
// Místnost herního studia: předměty jsou napojené na skutečná data webu (data připraví app.js – strankaHerna).
// Monitor uprostřed = kdo je živě, vlevo novinky, vpravo akce, TV = puls scény, šuplík = slevy, police = nejhranější hry,
// kalendář = akce v měsíci, neon = o webu. Klepnutí na předmět → onVyber(klic); kamera přiletí k předmětu.
// Nic se neposílá na server; obrázky z cizích webů se do textur nekreslí (CORS by plátno „zamkl“), jen text a barvy.
import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export function postavHernu(host, data, { onVyber, onNajeti, mobil }) {
  const W0 = host.clientWidth || 360, H0 = host.clientHeight || 640;
  const r = new T.WebGLRenderer({ antialias: !mobil, powerPreference: mobil ? "low-power" : "high-performance" });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, mobil ? 1.5 : 2));
  r.setSize(W0, H0, false);
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = !mobil; r.shadowMap.type = T.PCFSoftShadowMap;
  r.domElement.className = "herna-canvas";
  host.append(r.domElement);
  const sc = new T.Scene();
  sc.background = new T.Color("#07051a");
  const pm = new T.PMREMGenerator(r);
  sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  sc.environmentIntensity = 0.25;
  const uklid = [];
  const klikatelne = [];
  const klikaci = (o, klic) => { o.traverse((m) => { if (m.isMesh) { m.userData.klic = klic; klikatelne.push(m); } }); return o; };

  const PINK = "#ff3d7f", FIAL = "#9b5cff", CYAN = "#39d5ff", MANGO = "#ffc04d";
  const mat = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.1, ...o });
  const box = (w, h, d, m, x, y, z, rnd = 0) => { const g = rnd ? new RoundedBoxGeometry(w, h, d, 3, rnd) : new T.BoxGeometry(w, h, d); const me = new T.Mesh(g, m); me.position.set(x, y, z); me.castShadow = me.receiveShadow = !mobil; sc.add(me); return me; };
  const led = (w, h, d, c, x, y, z, i = 4) => box(w, h, d, new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i }), x, y, z);
  function platno(w, h, kresli) { const c = document.createElement("canvas"); c.width = w; c.height = h; kresli(c.getContext("2d"), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; uklid.push(t); return t; }
  const font = (x, v, b = 600) => { x.font = `${b} ${v}px Rubik, Inter, system-ui, sans-serif`; };
  const rr = (x, a, b, w, h, rad) => { x.beginPath(); x.roundRect(a, b, w, h, rad); };
  const zkrat = (x, t, max) => { t = String(t || ""); if (x.measureText(t).width <= max) return t; while (t.length > 1 && x.measureText(t + "…").width > max) t = t.slice(0, -1); return t + "…"; };

  // ---------- Obrazovky se skutečnými daty (překreslují se při obnově dat a každých 30 s kvůli odpočtu) ----------
  function obrazovka(kresli) {
    const c = document.createElement("canvas"); c.width = 1280; c.height = 760;
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; uklid.push(t);
    const prekresli = () => { const x = c.getContext("2d"); x.fillStyle = "#0e0b24"; x.fillRect(0, 0, c.width, c.height); kresli(x, c.width, c.height); t.needsUpdate = true; };
    return { tex: t, prekresli };
  }
  const BARVY_Z = [PINK, "#4fd88f", MANGO, CYAN, FIAL];
  const OBR = {
    zive: obrazovka((x, w) => {
      font(x, 54, 800); x.fillStyle = "#fff"; x.fillText("ŽIVĚ TEĎ", 100, 90); x.fillStyle = PINK; x.beginPath(); x.arc(64, 72, 14, 0, 7); x.fill();
      x.fillStyle = "#b9b2e6"; font(x, 32, 600); x.textAlign = "right"; x.fillText(`${data.zive.length} streamů`, w - 50, 88); x.textAlign = "left";
      if (!data.zive.length) { x.fillStyle = "#b9b2e6"; font(x, 40, 500); x.fillText("Teď nikdo nevysílá.", 50, 220); return; }
      data.zive.slice(0, 5).forEach((s, i) => { const y = 150 + i * 118, c = BARVY_Z[i % 5]; x.fillStyle = "#1c1740"; rr(x, 40, y, w - 80, 100, 20); x.fill();
        x.fillStyle = c; x.beginPath(); x.arc(100, y + 50, 34, 0, 7); x.fill(); x.strokeStyle = PINK; x.lineWidth = 5; x.stroke();
        x.fillStyle = "#0e0b24"; font(x, 36, 800); x.textAlign = "center"; x.fillText(String(s.jmeno || "?")[0].toUpperCase(), 100, y + 63); x.textAlign = "left";
        x.fillStyle = "#fff"; font(x, 40, 700); x.fillText(zkrat(x, s.jmeno, 720), 155, y + 45); x.fillStyle = "#b9b2e6"; font(x, 30, 500); x.fillText(zkrat(x, s.hra || "", 720), 155, y + 82);
        x.fillStyle = MANGO; font(x, 40, 800); x.textAlign = "right"; x.fillText(Number(s.divaci || 0).toLocaleString("cs-CZ"), w - 70, y + 62); x.textAlign = "left"; });
    }),
    novinky: obrazovka((x, w) => {
      font(x, 54, 800); x.fillStyle = "#fff"; x.fillText("NOVINKY", 50, 90);
      data.novinky.slice(0, 3).forEach((n, i) => { const y = 140 + i * 200, col = [CYAN, MANGO, "#4fd88f"][i]; x.fillStyle = "#1c1740"; rr(x, 40, y, w - 80, 180, 22); x.fill();
        const g = x.createLinearGradient(60, y + 20, 300, y + 160); g.addColorStop(0, col); g.addColorStop(1, FIAL); x.fillStyle = g; rr(x, 60, y + 20, 240, 140, 16); x.fill();
        x.fillStyle = col; font(x, 28, 700); x.fillText(zkrat(x, String(n.zdroj || n.typ || "").toUpperCase(), 820), 330, y + 58); x.fillStyle = "#fff"; font(x, 36, 700);
        const sl = String(n.nadpis || "").split(" "); let r1 = "", r2 = ""; for (const s of sl) (!r2 && x.measureText(r1 + s).width < 820 ? (r1 += s + " ") : (r2 += s + " "));
        x.fillText(r1.trim(), 330, y + 104); x.fillText(zkrat(x, r2.trim(), 820), 330, y + 148); });
    }),
    akce: obrazovka((x, w) => {
      font(x, 54, 800); x.fillStyle = "#fff"; x.fillText("AKCE A ODPOČTY", 50, 90);
      const odp = (iso) => { const ms = Date.parse(iso) - Date.now(); if (ms <= 0) return "právě běží"; const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4); return d ? `${d} d ${String(h).padStart(2, "0")} h` : `${h} h ${String(m).padStart(2, "0")} min`; };
      data.akce.slice(0, 2).forEach((a, i) => { const y = i ? 470 : 140, vys = i ? 230 : 300; x.fillStyle = "#1c1740"; rr(x, 40, y, w - 80, vys, 26); x.fill();
        x.fillStyle = "#b9b2e6"; font(x, 34, 600); x.fillText(zkrat(x, a.nazev + (a.bezi ? " – probíhá" : " – za"), w - 160), 80, y + 70);
        x.fillStyle = i ? PINK : MANGO; x.shadowColor = x.fillStyle; x.shadowBlur = 18; font(x, i ? 90 : 130, 800); x.fillText(a.zruseno ? "zrušeno" : odp(a.bezi ? a.do : a.od), 80, y + (i ? 180 : 220)); x.shadowBlur = 0; });
    }),
    puls: obrazovka((x, w) => {
      font(x, 54, 800); x.fillStyle = "#fff"; x.fillText("PULS ČESKÉ SCÉNY · 7 DNÍ", 50, 90);
      const g = data.graf, max = Math.max(1, ...g.map((b) => b.divaci || 0));
      if (g.length > 1) { x.strokeStyle = PINK; x.lineWidth = 7; x.shadowColor = PINK; x.shadowBlur = 16; x.beginPath();
        g.forEach((b, i) => { const X = 50 + i * ((w - 100) / (g.length - 1)), Y = 620 - ((b.divaci || 0) / max) * 440; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke(); x.shadowBlur = 0; }
      x.fillStyle = "#b9b2e6"; font(x, 36, 600); x.fillText(`${data.zive.length} živých streamů · ${data.divaku.toLocaleString("cs-CZ")} diváků teď`, 50, 700);
    }),
  };
  for (const o of Object.values(OBR)) o.prekresli();

// ---------- Místnost ----------
const podlaha = box(12, 0.1, 10, mat("#15111f", { roughness: 0.35, metalness: 0.2 }), 0, -0.05, 0);
box(12, 5, 0.1, mat("#110d20"), 0, 2.5, -4); // zadní stěna
box(0.1, 5, 10, mat("#140f26"), -6, 2.5, 1); // levá
box(0.1, 5, 10, mat("#140f26"), 6, 2.5, 1); // pravá
// akustické panely (šestihrany jako destičky)
for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
  const c = (i + j) % 3 === 0 ? "#2a1d4d" : "#1c1536";
  box(0.62, 0.62, 0.06, mat(c, { roughness: 0.9 }), -3.6 + i * 0.68 + (j % 2) * 0.34, 3.3 + j * 0.58, -3.92, 0.04);
}
// LED pásky: strop a podlaha
led(12, 0.04, 0.04, PINK, 0, 4.95, -3.9, 3);
led(0.04, 0.04, 10, FIAL, -5.92, 4.95, 1, 6);
led(0.04, 0.04, 10, FIAL, 5.92, 4.95, 1, 6);
led(12, 0.03, 0.03, CYAN, 0, 0.03, -3.92, 3);

// Neon „HERNÍ PULS“ s EKG
const neon = platno(1400, 300, (x, w, h) => {
  x.clearRect(0, 0, w, h); x.shadowColor = PINK; x.shadowBlur = 30; x.fillStyle = "#ffd1e3"; font(x, 150, 800); x.textAlign = "center"; x.fillText("HERNÍ PULS", w / 2, 175);
  x.strokeStyle = CYAN; x.shadowColor = CYAN; x.lineWidth = 9; x.beginPath();
  const p = [[100, 250], [420, 250], [470, 210], [520, 290], [570, 160], [630, 260], [680, 250], [1300, 250]]; p.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke();
});
const nm = new T.Mesh(new T.PlaneGeometry(3.4, 0.73), new T.MeshBasicMaterial({ map: neon, transparent: true, toneMapped: false }));
nm.position.set(0.2, 2.55, -3.93); sc.add(nm); klikaci(nm, "logo");

// ---------- Stůl a monitory ----------
const stul = mat("#1b1730", { roughness: 0.4, metalness: 0.3 });
box(4.6, 0.08, 1.3, stul, 0, 1.0, -2.9, 0.03);
box(0.08, 1, 1.1, stul, -2.2, 0.5, -2.9); box(0.08, 1, 1.1, stul, 2.2, 0.5, -2.9);
led(4.5, 0.02, 0.02, PINK, 0, 0.95, -2.27, 5); // pod hranou stolu

function monitor(tex, x, y, z, ry, w = 1.35, h = 0.8) {
  const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = ry; sc.add(g);
  const ram = new T.Mesh(new RoundedBoxGeometry(w + 0.06, h + 0.06, 0.05, 3, 0.02), mat("#0b0918", { metalness: 0.6, roughness: 0.3 })); ram.castShadow = true; g.add(ram);
  const scr = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.z = 0.03; g.add(scr);
  const zar = new T.Mesh(new T.PlaneGeometry(w * 1.25, h * 1.3), new T.MeshBasicMaterial({ color: FIAL, transparent: true, opacity: 0.12, toneMapped: false })); zar.position.z = -0.05; g.add(zar);
  const noha = new T.Mesh(new T.BoxGeometry(0.06, 0.35, 0.06), mat("#0b0918", { metalness: 0.7 })); noha.position.set(0, -h / 2 - 0.15, -0.05); g.add(noha);
  return g;
}
const monNovinky = monitor(OBR.novinky.tex, -1.42, 1.62, -3.05, 0.38); klikaci(monNovinky, "novinky");
const monZive = monitor(OBR.zive.tex, 0, 1.66, -3.2, 0, 1.5, 0.89); klikaci(monZive, "zive");
const monAkce = monitor(OBR.akce.tex, 1.42, 1.62, -3.05, -0.38); klikaci(monAkce, "akce");
// klávesnice a myš
box(0.9, 0.03, 0.3, mat("#0d0b1c", { metalness: 0.5 }), 0, 1.06, -2.5, 0.01);
const rgb = platno(512, 16, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); [PINK, FIAL, CYAN, "#4fd88f", MANGO, PINK].forEach((c, i) => g.addColorStop(i / 5, c)); x.fillStyle = g; x.fillRect(0, 0, w, h); });
const k = new T.Mesh(new T.PlaneGeometry(0.86, 0.26), new T.MeshBasicMaterial({ map: rgb, transparent: true, opacity: 0.85, toneMapped: false })); k.rotation.x = -Math.PI / 2; k.position.set(0, 1.078, -2.5); sc.add(k);
box(0.09, 0.035, 0.14, mat("#0d0b1c"), 0.62, 1.06, -2.5, 0.03);
led(0.02, 0.01, 0.1, CYAN, 0.62, 1.08, -2.5, 6);

// Velká TV na levé stěně – puls scény
const tv = monitor(OBR.puls.tex, -5.9, 2.5, -1.2, Math.PI / 2, 2.4, 1.4); klikaci(tv, "puls");

// ---------- Herní křeslo ----------
const kr = mat("#1a1530", { roughness: 0.5 }), akc = mat(PINK, { emissive: PINK, emissiveIntensity: 0.4 });
box(0.75, 0.14, 0.7, kr, -1.55, 0.62, -1.75, 0.06);
const oper = box(0.72, 1.1, 0.14, kr, -1.55, 1.25, -1.38, 0.07); oper.rotation.x = -0.12;
box(0.08, 1.0, 0.16, akc, -1.85, 1.25, -1.36, 0.04).rotation.x = -0.12; box(0.08, 1.0, 0.16, akc, -1.25, 1.25, -1.36, 0.04).rotation.x = -0.12;
box(0.08, 0.5, 0.08, mat("#222", { metalness: 0.8 }), -1.55, 0.3, -1.75);
for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; box(0.38, 0.04, 0.05, mat("#222", { metalness: 0.8 }), -1.55 + Math.cos(a) * 0.19, 0.06, -1.75 + Math.sin(a) * 0.19).rotation.y = -a; }

// koberec
const kob = new T.Mesh(new T.CircleGeometry(2.2, 48), mat("#231a3f", { roughness: 1 })); kob.rotation.x = -Math.PI / 2; kob.position.set(0, 0.01, -1.4); kob.receiveShadow = true; sc.add(kob);
const okr = new T.Mesh(new T.RingGeometry(2.15, 2.2, 64), new T.MeshBasicMaterial({ color: FIAL, toneMapped: false })); okr.rotation.x = -Math.PI / 2; okr.position.set(0, 0.015, -1.4); sc.add(okr);
// ---------- Police s hrami (pravá stěna) ----------
const police = mat("#1d1833", { roughness: 0.4, metalness: 0.3 });
const BARVY = [PINK, "#4fd88f", CYAN, FIAL, MANGO, CYAN, "#ff7a45", PINK, "#5cf2d0", FIAL];
for (let p = 0; p < 3; p++) {
  const y = 1.3 + p * 0.75;
  klikaci(box(0.4, 0.04, 2.6, police, 5.78, y, -1.4), "hry");
  led(0.02, 0.01, 2.5, p === 1 ? CYAN : FIAL, 5.6, y - 0.03, -1.4, 4);
  for (let i = 0; i < 8; i++) {
    const c = BARVY[(i + p * 3) % BARVY.length], n = (data.hry[(i + p * 8) % Math.max(1, data.hry.length)] || "HRA").toUpperCase().slice(0, 14);
    const obal = platno(256, 360, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, c); g.addColorStop(1, "#140f2e"); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = "#fff"; font(x, 34, 800); x.textAlign = "center"; x.fillText(n, w / 2, h - 40); });
    const hra = new T.Mesh(new T.BoxGeometry(0.05, 0.42, 0.3), [mat("#0e0b1f"), mat(c, { emissive: c, emissiveIntensity: 0.25 }), mat("#0e0b1f"), mat("#0e0b1f"), mat("#0e0b1f"), new T.MeshStandardMaterial({ map: obal })]);
    hra.position.set(5.75, y + 0.23, -2.5 + i * 0.3); hra.rotation.y = -Math.PI / 2 + (i === 3 && p === 1 ? 0.5 : 0); if (i === 3 && p === 1) hra.position.x -= 0.18;
    hra.castShadow = true; sc.add(hra); klikaci(hra, "hry");
  }
}
// ---------- Komoda se šuplíkem (otevřený, se slevami) ----------
const kom = mat("#1d1833", { roughness: 0.35, metalness: 0.35 });
box(1.4, 0.9, 0.7, kom, 3.7, 0.45, -3.5, 0.03);
const suplik = box(1.3, 0.22, 0.65, mat("#241d40", { roughness: 0.4 }), 3.7, 0.72, -2.95, 0.02);
led(1.2, 0.015, 0.015, MANGO, 3.7, 0.84, -2.63, 5); klikaci(suplik, "slevy");
for (let i = 0; i < Math.min(4, data.slevy.length); i++) {
  const c = [PINK, CYAN, "#4fd88f", MANGO][i];
  const t = platno(256, 160, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, c); g.addColorStop(1, "#140f2e"); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = "#fff"; font(x, 64, 800); x.fillText(`-${data.slevy[i]?.sleva || 0} %`, 20, 100); });
  const m = new T.Mesh(new T.BoxGeometry(0.28, 0.04, 0.4), [mat(c), mat(c), new T.MeshStandardMaterial({ map: t, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 0.35 }), mat(c), mat(c), mat(c)]);
  m.position.set(3.22 + i * 0.31, 0.86, -2.95); m.rotation.y = (i - 1.5) * 0.06; sc.add(m); klikaci(m, "slevy");
}
// ---------- Kalendář akcí (pravá zeď nad komodou) ----------
const kal = platno(600, 700, (x, w, h) => {
  x.fillStyle = "#f4f1ff"; x.fillRect(0, 0, w, h); x.fillStyle = PINK; x.fillRect(0, 0, w, 140); x.fillStyle = "#fff"; font(x, 70, 800); x.fillText(data.mesic.toUpperCase(), 40, 100);
  for (let d = 1; d <= data.dniMesice; d++) { const c = (d - 1 + data.posun) % 7, rw = Math.floor((d - 1 + data.posun) / 7); const X = 30 + c * 80, Y = 210 + rw * 95;
    const ak = data.dnyAkci.includes(d); x.fillStyle = ak ? MANGO : "#3a3160"; font(x, 40, ak ? 800 : 500); x.fillText(String(d), X + 10, Y);
    if (d < data.dnes) { x.strokeStyle = PINK; x.lineWidth = 6; x.beginPath(); x.moveTo(X, Y - 30); x.lineTo(X + 55, Y + 5); x.stroke(); }
    if (ak) { x.strokeStyle = MANGO; x.lineWidth = 5; x.beginPath(); x.arc(X + 26, Y - 14, 34, 0, 7); x.stroke(); } }
});
const km = new T.Mesh(new T.PlaneGeometry(0.75, 0.875), new T.MeshStandardMaterial({ map: kal, roughness: 0.8 })); km.position.set(5.94, 2.2, -3.3 + 0.1); km.rotation.y = -Math.PI / 2; sc.add(km); klikaci(km, "akce");

// ---------- Květina, světla ----------
box(0.3, 0.35, 0.3, mat("#2a2346"), -2.8, 0.18, -3.4, 0.05);
for (let i = 0; i < 9; i++) { const s = new T.Mesh(new T.SphereGeometry(0.18 + (i % 3) * 0.04, 12, 10), mat("#2f8a4c", { roughness: 0.8 })); s.position.set(-2.8 + Math.sin(i * 2.1) * 0.14, 0.55 + i * 0.07, -3.4 + Math.cos(i * 2.1) * 0.14); s.castShadow = true; sc.add(s); }
sc.add(new T.HemisphereLight("#8f86e6", "#1a1530", 0.35));
const sv = (c, i, x, y, z, d = 7) => { const l = new T.PointLight(c, i, d, 2); l.position.set(x, y, z); sc.add(l); return l; };
sv(PINK, 9, -2.5, 4.2, -2.8); sv(FIAL, 11, 2.5, 4.2, -2.8); sv("#c9c2ff", 6, 0, 3.5, 1.5, 9); sv(CYAN, 7, 5, 2.5, -1.4, 4); sv(MANGO, 5, 3.7, 1.2, -2.6, 3);
sv("#9b8cff", 10, 0, 2, -2.3, 4); // záře monitorů
const spot = new T.SpotLight("#ffe9d6", 25, 12, 0.6, 0.6, 1.5); spot.position.set(0, 4.8, 1); spot.target.position.set(0, 1, -2.8); spot.castShadow = !mobil; spot.shadow.mapSize.set(1024, 1024); sc.add(spot, spot.target);


  // ---------- Štítky „ťukni“ ----------
  const stitky = [];
  function stitek(text, x, y, z, klic) {
    const t = platno(600, 120, (c, w, h) => { c.fillStyle = "rgba(12,9,32,.86)"; rr(c, 4, 4, w - 8, h - 8, 50); c.fill(); c.strokeStyle = MANGO; c.lineWidth = 5; c.stroke(); c.fillStyle = "#fff"; font(c, 40, 700); c.textAlign = "center"; c.fillText(text, w / 2, 75); });
    const m = new T.SpriteMaterial({ map: t, depthTest: false, toneMapped: false }); uklid.push(m);
    const s = new T.Sprite(m); s.scale.set(1.15, 0.23, 1); s.position.set(x, y, z); s.renderOrder = 9; s.userData.klic = klic; sc.add(s); stitky.push(s); klikatelne.push(s);
  }
  stitek("👆 Živě teď", 0, 2.32, -3.0, "zive");
  stitek("👆 Novinky", -1.5, 2.22, -2.9, "novinky");
  stitek("👆 Akce a odpočty", 1.5, 2.22, -2.9, "akce");
  stitek("👆 Slevy", 3.6, 1.25, -2.5, "slevy");
  stitek("👆 Nejhranější hry", 5.2, 3.3, -1.0, "hry");
  stitek("👆 Puls scény", -5.2, 3.45, -0.9, "puls");

  // ---------- Kamera, ovládání, pohledy ----------
  const cam = new T.PerspectiveCamera(mobil ? 68 : 50, W0 / H0, 0.1, 100);
  const POHLEDY = {
    prehled: mobil ? [[2.1, 2.05, 3.3], [0.5, 1.5, -2.4]] : [[1.9, 1.95, 2.5], [0.9, 1.5, -2.6]],
    zive: [[0, 1.7, -1.3], [0, 1.66, -3.2]], novinky: [[-0.75, 1.68, -1.75], [-1.42, 1.62, -3.05]], akce: [[0.8, 1.68, -1.75], [1.42, 1.62, -3.05]],
    puls: [[-3.4, 2.4, -1.2], [-5.9, 2.4, -1.2]], slevy: [[3.6, 2.0, -1.2], [3.7, 0.8, -2.95]], hry: [[3.4, 2.1, -1.4], [5.75, 2.0, -1.4]],
    logo: [[0.2, 2.4, -0.6], [0.2, 2.5, -3.9]],
  };
  const ovl = new OrbitControls(cam, r.domElement);
  ovl.enableDamping = true; ovl.dampingFactor = 0.08; ovl.enablePan = false;
  ovl.minDistance = 0.8; ovl.maxDistance = 7.5; ovl.minPolarAngle = 0.9; ovl.maxPolarAngle = 1.75;
  ovl.rotateSpeed = 0.5; ovl.zoomSpeed = 0.6;
  const nastav = (k) => { const [p, t] = POHLEDY[k] || POHLEDY.prehled; cam.position.set(...p); ovl.target.set(...t); ovl.update(); };
  nastav("prehled");
  let let_ = null; // probíhající přelet kamery
  function letNa(k) {
    const [p, t] = POHLEDY[k] || POHLEDY.prehled;
    const kp = new T.Vector3(...p), kt = new T.Vector3(...t);
    if (k !== "prehled") {
      // Panel s údaji zakrývá na počítači pravou část, na telefonu spodek → předmět posuneme do volné části obrazu.
      const smer = new T.Vector3().subVectors(kt, kp).normalize(), vpravo = new T.Vector3().crossVectors(smer, new T.Vector3(0, 1, 0)).normalize();
      if (mobil) { kt.y -= 0.32; kp.addScaledVector(smer, -0.35); }
      else { kp.addScaledVector(vpravo, 0.38); kt.addScaledVector(vpravo, 0.38); }
    }
    let_ = { z: cam.position.clone(), zt: ovl.target.clone(), k: kp, kt, t0: performance.now(), dur: 900 };
    for (const s of stitky) s.visible = k === "prehled";
  }

  // Bloom (záře neonů) jen na počítači – na telefonu by zbytečně žral výkon.
  let comp = null;
  if (!mobil) { comp = new EffectComposer(r); comp.addPass(new RenderPass(sc, cam)); comp.addPass(new UnrealBloomPass(new T.Vector2(W0, H0), 0.42, 0.45, 0.86)); comp.addPass(new OutputPass()); }

  // ---------- Klepnutí a najetí ----------
  const ray = new T.Raycaster(), mys = new T.Vector2();
  const najdi = (e) => { const b = r.domElement.getBoundingClientRect(); mys.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(mys, cam); const h = ray.intersectObjects(klikatelne.filter((o) => o.visible !== false), false); return h[0]?.object.userData.klic || null; };
  let dolu = null;
  const pd = (e) => { dolu = [e.clientX, e.clientY]; };
  const pu = (e) => { if (!dolu || Math.hypot(e.clientX - dolu[0], e.clientY - dolu[1]) > 8) return; const k = najdi(e); if (k) { letNa(k); onVyber(k); } };
  let posl = 0;
  const pm2 = (e) => { if (e.pointerType !== "mouse" || e.buttons) return; const ted = performance.now(); if (ted - posl < 70) return; posl = ted; const k = najdi(e); r.domElement.style.cursor = k ? "pointer" : "grab"; onNajeti?.(k); };
  r.domElement.addEventListener("pointerdown", pd); r.domElement.addEventListener("pointerup", pu); r.domElement.addEventListener("pointermove", pm2);

  // ---------- Velikost, viditelnost, smyčka ----------
  const zmena = () => { const w = host.clientWidth || 300, h = host.clientHeight || 300; r.setSize(w, h, false); comp?.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(zmena); ro.observe(host); zmena();
  let videt = true; const io = new IntersectionObserver((z) => { videt = z[0].isIntersecting; }); io.observe(host);
  let bezi = true, raf, cas = 0, minule = performance.now(), posledniOdpocet = 0;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smycka = (ted) => {
    if (!bezi) return;
    raf = requestAnimationFrame(smycka);
    if (!host.isConnected) { zrus(); return; }
    const dt = Math.min(0.1, (ted - minule) / 1000); minule = ted;
    if (!videt || document.hidden) return; // šetří baterii
    cas += dt;
    if (let_) { const t = Math.min(1, (ted - let_.t0) / let_.dur), e = ease(t); cam.position.lerpVectors(let_.z, let_.k, e); ovl.target.lerpVectors(let_.zt, let_.kt, e); if (t >= 1) let_ = null; }
    if (ted - posledniOdpocet > 30000) { posledniOdpocet = ted; OBR.akce.prekresli(); }
    for (const s of stitky) s.material.opacity = 0.8 + Math.sin(cas * 2.2) * 0.2;
    ovl.update();
    comp ? comp.render() : r.render(sc, cam);
  };
  raf = requestAnimationFrame(smycka);
  function zrus() {
    if (!bezi) return; bezi = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); ovl.dispose();
    sc.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => { x.map?.dispose?.(); x.dispose?.(); }); });
    for (const x of uklid) x.dispose?.(); pm.dispose(); comp?.dispose?.(); r.dispose(); r.domElement.remove();
  }
  return {
    zrus,
    zpet() { letNa("prehled"); },
    jdiNa(k) { letNa(k); },
    obnov(nova) { Object.assign(data, nova); for (const o of Object.values(OBR)) o.prekresli(); },
  };
}

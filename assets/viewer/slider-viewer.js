import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const TYPES = { uint16: Uint16Array, uint32: Uint32Array, int16: Int16Array, float32: Float32Array };
const SYNC = new Map();
let syncing = false;

function crWeights(x, lo, hi, K) {
  const t = ((Math.min(Math.max(x, lo), hi) - lo) / (hi - lo)) * (K - 1);
  const i = Math.min(Math.floor(t), K - 2);
  const f = t - i, f2 = f * f, f3 = f2 * f;
  const w = [(-f3 + 2 * f2 - f) / 2, (3 * f3 - 5 * f2 + 2) / 2, (-3 * f3 + 4 * f2 + f) / 2, (f3 - f2) / 2];
  const idx = [i - 1, i, i + 1, i + 2].map((j) => Math.min(Math.max(j, 0), K - 1));
  return [idx, w];
}

function tableAt(mb, x) {
  const n = mb.n, T = mb.table;
  const f = (v) => {
    const t = ((Math.min(Math.max(v, mb.lo), mb.hi) - mb.lo) / (mb.hi - mb.lo)) * (n - 1);
    const i = Math.min(Math.floor(t), n - 2);
    return [i, t - i];
  };
  const [i, fi] = f(x[mb.sliders[0]]), [j, fj] = f(x[mb.sliders[1]]);
  return (1 - fi) * ((1 - fj) * T[i * n + j] + fj * T[i * n + j + 1]) +
    fi * ((1 - fj) * T[(i + 1) * n + j] + fj * T[(i + 1) * n + j + 1]);
}

const SVGNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function makeTextLatent(host, L, S) {
  const ax = L.sliders.map((sl) => sl.axis), D = ax.length;
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  const grow = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  L.sliders.forEach((_, i) => { for (const t of [S[i].lo, S[i].hi, 1]) grow(t * ax[i][0], t * ax[i][1]); });
  for (let m = 0; m < 2 ** D; m++) {
    let x = 0, y = 0;
    for (let i = 0; i < D; i++) { const t = (m >> i) & 1 ? S[i].hi : S[i].lo; x += t * ax[i][0]; y += t * ax[i][1]; }
    grow(x, y);
  }
  const k = Math.min(66 / Math.max(x1 - x0, 1e-9), 56 / Math.max(y1 - y0, 1e-9));
  const CX = 50 - ((x0 + x1) / 2) * k, CY = 50 + ((y0 + y1) / 2) * k;
  const X = (x) => CX + x * k, Y = (y) => CY - y * k;
  const svg = svgEl("svg", { viewBox: "0 0 100 100", class: "sv-latent-svg", role: "img",
    "aria-label": "latent space (2D PCA): each text slider's code from the origin to where its 3D reconstruction is encoded" }, host);
  const defs = svgEl("defs", {}, svg);
  svgEl("circle", { cx: X(0), cy: Y(0), r: 1.4, class: "sv-latent-origin" }, svg);
  const unit = (i) => { const n = Math.hypot(ax[i][0], ax[i][1]); return [ax[i][0] / n, ax[i][1] / n, n]; };
  const upOf = (ux, uy) => (ux >= 0 ? [-uy, ux] : [uy, -ux]);
  {
    const [ux, uy] = unit(0), up = upOf(ux, uy);
    const o = svgEl("text", { x: X(0) - up[0] * 4.5, y: Y(0) + up[1] * 4.5 + 2.2,
      "text-anchor": up[0] >= 0 ? "end" : "start", class: "sv-latent-note" }, svg);
    o.innerHTML = '<tspan font-style="italic">w</tspan> = 0';
  }
  L.sliders.forEach((sl, i) => {
    const [px, py] = ax[i], c = sl.color, [ux, uy, n] = unit(i), up = upOf(ux, uy);
    svgEl("line", { x1: X(S[i].lo * px), y1: Y(S[i].lo * py), x2: X(S[i].hi * px), y2: Y(S[i].hi * py), stroke: c,
      class: "sv-latent-range" }, svg);
    const m = svgEl("marker", { id: `svtl-${sl.name}`, viewBox: "0 0 10 10", refX: 8.5, refY: 5, markerWidth: 3.6,
      markerHeight: 3.6, orient: "auto", markerUnits: "strokeWidth" }, defs);
    svgEl("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: c }, m);
    const ring = 3.4, len = n * k - ring - 0.5;
    svgEl("line", { x1: X(0), y1: Y(0), x2: X(0) + ux * len, y2: Y(0) - uy * len, stroke: c, class: "sv-latent-vec",
      "marker-end": `url(#svtl-${sl.name})` }, svg);
    svgEl("circle", { cx: X(px), cy: Y(py), r: ring, stroke: c, class: "sv-latent-ring" }, svg);
    const w = svgEl("text", { x: X(px / 2) + up[0] * 3.5, y: Y(py / 2) - up[1] * 3.5,
      "text-anchor": up[0] >= 0 ? "start" : "end", fill: c, class: "sv-latent-w" }, svg);
    w.innerHTML = `w<tspan class="sv-latent-sub" dy="1.6">${sl.short || sl.label.toLowerCase()}</tspan>`;
    if (D === 1) {
      const t = svgEl("text", { x: Math.min(Math.max(X(px), 22), 78), y: Math.min(Y(py) + 9.5, 97),
        "text-anchor": "middle", fill: c, class: "sv-latent-name" }, svg);
      t.textContent = "3D reconstruction";
    }
  });
  if (D === 1) {
    const dot = svgEl("circle", { r: 2.3, style: `fill:${L.sliders[0].color}`, class: "sv-latent-dot" }, svg);
    return (codes) => { dot.setAttribute("cx", X(codes[0] * ax[0][0])); dot.setAttribute("cy", Y(codes[0] * ax[0][1])); };
  }
  if (D === 2) {
    const C = L.sliders.map((sl) => sl.color);
    const par = [svgEl("line", { stroke: C[1], class: "sv-latent-par" }, svg),
      svgEl("line", { stroke: C[0], class: "sv-latent-par" }, svg)];
    const segs = C.map((c) => svgEl("line", { stroke: c, class: "sv-latent-seg" }, svg));
    const ends = C.map((c) => svgEl("circle", { r: 1.2, style: `fill:${c}` }, svg));
    const dot = svgEl("circle", { r: 2.3, class: "sv-latent-dot" }, svg);
    const set = (e, x1, y1, x2, y2) => { e.setAttribute("x1", X(x1)); e.setAttribute("y1", Y(y1));
      e.setAttribute("x2", X(x2)); e.setAttribute("y2", Y(y2)); };
    return (codes) => {
      const p = [0, 1].map((i) => [codes[i] * ax[i][0], codes[i] * ax[i][1]]);
      const sx = p[0][0] + p[1][0], sy = p[0][1] + p[1][1];
      p.forEach((q, i) => { set(segs[i], 0, 0, q[0], q[1]); ends[i].setAttribute("cx", X(q[0])); ends[i].setAttribute("cy", Y(q[1])); });
      set(par[0], p[0][0], p[0][1], sx, sy);
      set(par[1], p[1][0], p[1][1], sx, sy);
      dot.setAttribute("cx", X(sx)); dot.setAttribute("cy", Y(sy));
    };
  }
  const segs = L.sliders.map((sl) => svgEl("line", { stroke: sl.color, class: "sv-latent-seg" }, svg));
  const dot = svgEl("circle", { r: 2.3, class: "sv-latent-dot" }, svg);
  return (codes) => {
    let x = 0, y = 0;
    segs.forEach((g, i) => {
      const nx = x + codes[i] * ax[i][0], ny = y + codes[i] * ax[i][1];
      g.setAttribute("x1", X(x)); g.setAttribute("y1", Y(y)); g.setAttribute("x2", X(nx)); g.setAttribute("y2", Y(ny));
      x = nx; y = ny;
    });
    dot.setAttribute("cx", X(x)); dot.setAttribute("cy", Y(y));
  };
}

function fmt(v) {
  return (v < 0 ? "−" : "+") + Math.abs(v).toFixed(2);
}

async function loadMesh(spec) {
  const [meta, buf] = await Promise.all([
    fetch(spec.meta).then((r) => r.json()),
    fetch(spec.bin).then((r) => r.arrayBuffer()),
  ]);
  const arr = (name) => {
    const L = meta.layout[name];
    return new TYPES[L.dtype](buf, L.offset, L.shape.reduce((a, b) => a * b, 1));
  };
  const N = meta.n_verts, N3 = 3 * N, k = meta.k;
  const basisQ = arr("basis");
  const basis = new Float32Array(k * N3);
  for (let c = 0; c < k; c++) {
    const s = meta.basis_scale[c];
    for (let j = 0; j < N3; j++) basis[c * N3 + j] = basisQ[c * N3 + j] * s;
  }
  const weld = arr("weld");
  let nWeld = 0;
  for (let j = 0; j < N; j++) nWeld = Math.max(nWeld, weld[j] + 1);
  let tex = null;
  if (spec.tex) {
    tex = await new THREE.TextureLoader().loadAsync(spec.tex);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
  }
  const faces = arr("faces");
  return {
    meta, N, N3, k, K: meta.K, S: meta.sliders, faces, uv: arr("uv"), weld, nWeld, mean: arr("mean"), basis,
    coeffs: arr("coeffs"), tex, label: spec.label,
    index: faces.length > 65535 || N > 65535 ? new Uint32Array(faces) : new Uint16Array(faces),
  };
}

async function init(root) {
  const status = root.querySelector(".sv-status");
  const specEls = [...root.querySelectorAll(".sv-mesh")];
  const specs = specEls.length
    ? specEls.map((el) => ({ label: el.dataset.label || "", meta: el.dataset.meta, bin: el.dataset.bin, tex: el.dataset.tex }))
    : [{ label: "", meta: root.dataset.meta, bin: root.dataset.bin, tex: root.dataset.tex }];
  const cache = new Map();
  const getMesh = (i) => {
    if (!cache.has(i)) cache.set(i, loadMesh(specs[i]));
    return cache.get(i);
  };
  let M = await getMesh(0);

  const canvas = root.querySelector(".sv-canvas canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 50);
  const [az, el] = (root.dataset.view || "35 14").split(/\s+/).map(Number);
  const [dist, ty] = (root.dataset.frame || "2.8 0.56").split(/\s+/).map(Number);
  const target = new THREE.Vector3(0, ty, 0);
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  camera.position.set(-dist * Math.cos(e) * Math.cos(a), target.y + dist * Math.sin(e), dist * Math.cos(e) * Math.sin(a));
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9184, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-1.2, 3.0, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.5, far: 8 });
  sun.shadow.radius = 6;
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.castShadow = true;
  scene.add(mesh);
  let pos, nrm, acc;
  const coef = new Float32Array(256);
  function useMesh(m) {
    M = m;
    const geom = new THREE.BufferGeometry();
    pos = new Float32Array(m.N3);
    nrm = new Float32Array(m.N3);
    acc = new Float32Array(3 * m.nWeld);
    geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geom.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    geom.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(m.uv), 2));
    geom.setIndex(new THREE.BufferAttribute(m.index, 1));
    mesh.geometry.dispose();
    mesh.geometry = geom;
    mat.map = m.tex;
    mat.color.set(m.tex ? 0xffffff : 0xb0b0b0);
    mat.needsUpdate = true;
    if (m.label) canvas.setAttribute("aria-label", `3D view of the ${m.label.toLowerCase()}; drag to rotate`);
  }
  useMesh(M);

  function pose(s) {
    const { S, K, k, N, N3, coeffs, basis, mean, faces, weld } = M;
    const D = S.length;
    const iw = S.map((sl, d) => crWeights(s[d], sl.lo, sl.hi, K));
    coef.fill(0);
    if (k > 0) for (let n = 0; n < 4 ** D; n++) {
      let w = 1, base = 0;
      for (let d = 0, m = n; d < D; d++, m >>= 2) {
        w *= iw[d][1][m & 3];
        base = base * K + iw[d][0][m & 3];
      }
      if (w === 0) continue;
      base *= k;
      for (let c = 0; c < k; c++) coef[c] += w * coeffs[base + c];
    }
    pos.set(mean);
    for (let c = 0; c < k; c++) {
      const cc = coef[c], off = c * N3;
      for (let j = 0; j < N3; j++) pos[j] += cc * basis[off + j];
    }
    let minY = Infinity;
    for (let j = 1; j < N3; j += 3) minY = Math.min(minY, pos[j]);
    for (let j = 1; j < N3; j += 3) pos[j] -= minY;
    acc.fill(0);
    for (let f = 0; f < faces.length; f += 3) {
      const A = 3 * faces[f], B = 3 * faces[f + 1], C = 3 * faces[f + 2];
      const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2];
      const vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const V of [faces[f], faces[f + 1], faces[f + 2]]) {
        const o = 3 * weld[V];
        acc[o] += nx; acc[o + 1] += ny; acc[o + 2] += nz;
      }
    }
    for (let j = 0; j < N; j++) {
      const o = 3 * weld[j], x = acc[o], y = acc[o + 1], z = acc[o + 2];
      const l = Math.hypot(x, y, z) || 1;
      nrm[3 * j] = x / l; nrm[3 * j + 1] = y / l; nrm[3 * j + 2] = z / l;
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.attributes.normal.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  }

  const controlsBox = root.querySelector(".sv-controls");
  let poseDirty = true, needRender = true;
  if (specs.length > 1) {
    let bar = root.querySelector(".sv-meshes");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "sv-meshes";
      controlsBox.prepend(bar);
    }
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "shape");
    const buttons = specs.map((sp, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sv-mesh-btn";
      b.textContent = sp.label || `Shape ${i + 1}`;
      b.setAttribute("aria-pressed", i === 0 ? "true" : "false");
      b.addEventListener("click", async () => {
        if (b.getAttribute("aria-pressed") === "true") return;
        buttons.forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
        root.classList.add("sv-busy");
        try {
          const m = await getMesh(i);
          if (b.getAttribute("aria-pressed") !== "true") return;
          useMesh(m);
          refresh();
        } catch (err) {
          console.error(err);
        } finally {
          root.classList.remove("sv-busy");
        }
      });
      bar.appendChild(b);
      return b;
    });
  }

  const S0 = M.S;
  const box = root.querySelector(".sv-sliders");
  const formula = root.querySelector(".sv-formula");
  const init0 = (root.dataset.values || "").trim().split(/\s+/).map(Number);
  const vals = S0.map((_, i) => (Number.isFinite(init0[i]) ? init0[i] : 0));
  const textColor = M.meta.latent_text ? M.meta.latent_text.sliders.map((x) => x.color) : [];
  const inputs = [], outs = [];
  let codes = vals.slice();
  function codeValues(m, u) {
    const ends = (sl) => [sl.min ?? sl.lo, sl.max ?? sl.hi];
    const x = u.map((v, i) => {
      const [uLo, uHi] = ends(S0[i]), [lo, hi] = ends(m.S[i]);
      return v < 0 ? (v / uLo) * lo : (v / uHi) * hi;
    });
    m.S.forEach((sl, i) => {
      if (sl.min_by && u[i] < 0) x[i] = (u[i] / ends(S0[i])[0]) * tableAt(sl.min_by, x);
    });
    return x;
  }
  S0.forEach((sl, i) => {
    if (!box) return;
    const row = document.createElement("label");
    row.className = "sv-row";
    const kc = textColor.length > 1 && textColor[i];
    const key = kc ? `<span class="sv-key" style="background:${kc}"></span>` : "";
    row.innerHTML = `<span class="sv-name">${key}${sl.label}</span>` +
      `<input type="range" min="${sl.lo}" max="${sl.hi}" step="0.01" value="${vals[i]}">` +
      `<output>${fmt(vals[i])}</output>`;
    if (sl.note) row.title = sl.note;
    box.appendChild(row);
    inputs.push(row.querySelector("input"));
    outs.push(row.querySelector("output"));
  });
  function refresh() {
    inputs.forEach((inp, i) => {
      vals[i] = parseFloat(inp.value);
    });
    codes = codeValues(M, vals);
    outs.forEach((o, i) => { o.textContent = fmt(codes[i]); });
    if (formula) {
      formula.innerHTML = S0.map((sl, i) => {
        const sign = codes[i] < 0 ? "−" : (i ? "+" : ""), lead = i ? `${sign}&nbsp;` : `<i>w</i>&nbsp;=&nbsp;${sign}`;
        return `<span class="sv-term">${lead}${Math.abs(codes[i]).toFixed(2)}&thinsp;` +
          `<span style="color:${textColor[i] || "inherit"}"><i>w</i><sub>${sl.short || sl.label.toLowerCase()}</sub></span></span>`;
      }).join(" ");
    }
    if (latent) latent(codes);
    poseDirty = true;
  }
  let latent = null;
  const lhost = root.querySelector(".tf-latent");
  if (lhost && M.meta.latent_text) latent = makeTextLatent(lhost, M.meta.latent_text, S0);
  else if (lhost) lhost.remove();
  inputs.forEach((inp) => inp.addEventListener("input", refresh));
  const reset = root.querySelector(".sv-reset");
  if (reset) reset.addEventListener("click", () => { inputs.forEach((inp) => (inp.value = 0)); refresh(); });
  refresh();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  let visible = true;
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(canvas);
  controls.addEventListener("change", () => (needRender = true));
  const group = root.dataset.sync;
  if (group) {
    const me = { camera, target, controls, kick: () => (needRender = true) };
    const peers = SYNC.get(group) || [];
    peers.push(me);
    SYNC.set(group, peers);
    controls.addEventListener("change", () => {
      if (syncing) return;
      syncing = true;
      const dir = camera.position.clone().sub(target).normalize();
      for (const p of peers) {
        if (p === me) continue;
        const d = p.camera.position.distanceTo(p.target);
        p.camera.position.copy(p.target).addScaledVector(dir, d);
        p.camera.lookAt(p.target);
        p.controls.update();
        p.kick();
      }
      syncing = false;
    });
  }
  function loop() {
    requestAnimationFrame(loop);
    if (!visible) return;
    resize();
    controls.update();
    if (poseDirty) { pose(codes); poseDirty = false; needRender = true; }
    if (needRender) { renderer.render(scene, camera); needRender = false; }
  }
  new ResizeObserver(() => { needRender = true; }).observe(canvas);
  if (status) status.remove();
  root.classList.add("sv-ready");
  loop();
}

document.querySelectorAll(".slider-viewer").forEach((root) => {
  init(root).catch((err) => {
    console.error(err);
    const s = root.querySelector(".sv-status");
    if (s) s.textContent = "The 3D viewer could not load (it needs WebGL and JavaScript).";
  });
});

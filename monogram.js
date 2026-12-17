// 3D AB monogram for the intro screen.
// Geometry comes from the original AB monogram file (docs/source/ab-monogram-original.html).
// It auto-orbits 360°, can be dragged, floats, casts soft shadows, and plays the AB clips
// (from the backoffice "AB clips" list) across the front, sides and back, rotating every 8 seconds.

import * as THREE from './three.module.js';
import { OrbitControls } from './OrbitControls.js';
import { RoomEnvironment } from './RoomEnvironment.js';

const BG = 0xe8e8e8;
const ROTATE_EVERY_MS = 8100;

/** Builds the fused AB outline with its three holes. */
function abShape() {
  const s = new THREE.Shape();
  s.moveTo(-1.68, -1.12); s.lineTo(-0.88, -1.12); s.lineTo(-0.78, -0.78); s.lineTo(-0.22, -0.78); s.lineTo(-0.12, -1.12); s.lineTo(0.88, -1.12);
  s.bezierCurveTo(1.48, -1.12, 1.72, -0.78, 1.72, -0.45); s.bezierCurveTo(1.72, -0.14, 1.48, 0.02, 1.24, 0.06); s.lineTo(1.24, 0.1);
  s.bezierCurveTo(1.45, 0.14, 1.64, 0.32, 1.64, 0.6); s.bezierCurveTo(1.64, 0.94, 1.38, 1.12, 0.84, 1.12);
  s.lineTo(0.06, 1.12); s.lineTo(0.06, 0.42); s.lineTo(-0.34, 1.12); s.lineTo(-1.02, 1.12); s.closePath();

  const h1 = new THREE.Path();
  h1.moveTo(-0.72, -0.26); h1.lineTo(-0.32, -0.26); h1.lineTo(-0.56, 0.46); h1.closePath();
  const h2 = new THREE.Path();
  h2.moveTo(0.46, 0.3); h2.lineTo(0.84, 0.3); h2.bezierCurveTo(1.04, 0.3, 1.12, 0.4, 1.12, 0.54); h2.bezierCurveTo(1.12, 0.68, 1.04, 0.76, 0.84, 0.76); h2.lineTo(0.46, 0.76); h2.closePath();
  const h3 = new THREE.Path();
  h3.moveTo(0.46, -0.74); h3.lineTo(0.88, -0.74); h3.bezierCurveTo(1.1, -0.74, 1.2, -0.62, 1.2, -0.46); h3.bezierCurveTo(1.2, -0.3, 1.1, -0.2, 0.88, -0.2); h3.lineTo(0.46, -0.2); h3.closePath();
  s.holes.push(h1, h2, h3);
  return s;
}

/** Extrudes the AB and splits it into 3 material groups: 0 front, 1 sides, 2 back, each with its own UVs. */
function abGeometry() {
  const depth = 1.18;
  let geo = new THREE.ExtrudeGeometry(abShape(), { depth, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 4, curveSegments: 48 });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  geo = geo.toNonIndexed();

  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;

  geo.clearGroups();
  let group = -1, start = 0;
  for (let t = 0; t < p.count / 3; t++) {
    const i = t * 3;
    const nz = (n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2)) / 3;
    const g = nz > 0.72 ? 0 : nz < -0.72 ? 2 : 1;
    if (g !== group) {
      if (group !== -1) geo.addGroup(start, i - start, group);
      group = g;
      start = i;
    }
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const u = (p.getX(idx) - b.min.x) / sx;
      const w = (p.getY(idx) - b.min.y) / sy;
      const z = (p.getZ(idx) - b.min.z) / sz;
      if (g === 0) { uv[idx * 2] = u; uv[idx * 2 + 1] = w; }
      else if (g === 2) { uv[idx * 2] = 1 - u; uv[idx * 2 + 1] = w; } // mirrored so the back reads correctly
      else { uv[idx * 2] = ((u * 0.65 + w * 0.35) + z * 0.55) % 1; uv[idx * 2 + 1] = w * 0.85 + z * 0.15; }
    }
  }
  geo.addGroup(start, p.count - start, group);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/**
 * Starts the intro scene.
 * @param {object} o
 * @param {HTMLElement} o.intro      the #intro element (the scene stops when it is hidden)
 * @param {HTMLElement} o.box        container for the canvas
 * @param {HTMLElement} o.captionEl  element that shows the name of the clip on the front
 * @param {Array} o.films            up to 3 films (stills used until the clips are playing)
 * @param {Array} o.clips            [{src, label}] silent loops for the faces
 */
export function startMonogram({ intro, box, captionEl, films = [], clips = [] }) {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 14, 34);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    console.warn('WebGL is not available; the intro shows without the 3D AB.', err);
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  box.appendChild(renderer.domElement);

  // Studio light: soft environment, key, fill and rim.
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  scene.add(new THREE.AmbientLight(0xffffff, 0.65));
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(4.5, 7.5, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { near: 1, far: 20, left: -4.2, right: 4.2, top: 4.2, bottom: -4.2 });
  key.shadow.bias = -0.0005;
  key.shadow.radius = 6;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xf4f6ff, 0.55);
  fill.position.set(-5.5, 2, 4);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.7);
  rim.position.set(0, 4, -6.5);
  scene.add(rim);

  // Floor shadow + soft contact shadow under the floating AB.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 28), new THREE.ShadowMaterial({ color: 0x111111, opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.52;
  floor.receiveShadow = true;
  scene.add(floor);
  const sc = document.createElement('canvas');
  sc.width = sc.height = 512;
  {
    const c = sc.getContext('2d');
    const g = c.createRadialGradient(256, 256, 20, 256, 256, 240);
    g.addColorStop(0, 'rgba(0,0,0,.22)');
    g.addColorStop(0.45, 'rgba(0,0,0,.1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 512);
  }
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0.15, -1.515, 0.1);
  scene.add(contact);

  // Faces: a moving light sweep in each film's colours until stills or clips arrive.
  const sweeps = [0, 1, 2].map((i) => {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 640;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
    const cols = films[i] && films[i].colors && films[i].colors.length === 3 ? films[i].colors : ['#8d7964', '#594b3e', '#26221f'];
    return { c, ctx: c.getContext('2d'), tex, cols, live: true };
  });
  function drawSweeps(t) {
    for (const s of sweeps) {
      if (!s.live) continue;
      const { ctx, c } = s, w = c.width, h = c.height;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, s.cols[0]); g.addColorStop(0.5, s.cols[1]); g.addColorStop(1, s.cols[2]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(245,232,214,.2)';
      for (let i = -2; i < 6; i++) {
        const x = ((i * 220 + t * 55) % (w + 300)) - 150;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 95, 0); ctx.lineTo(x - 65, h); ctx.lineTo(x - 160, h); ctx.fill();
      }
      s.tex.needsUpdate = true;
    }
  }

  const mats = sweeps.map((s, i) => new THREE.MeshStandardMaterial({ map: s.tex, roughness: i === 1 ? 0.56 : 0.52, metalness: 0.04 }));
  const setFace = (i, tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
    mats[i].map = tex;
    mats[i].needsUpdate = true;
    sweeps[i].live = false;
  };

  // Stills from Vimeo while the clips load.
  const hasVideo = [false, false, false];
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  films.slice(0, 3).forEach((f, i) => {
    if (!f.thumb && !f.still) return;
    loader.load(f.still || `https://i.vimeocdn.com/video/${f.thumb}-d_1280`, (tex) => { if (!hasVideo[i]) setFace(i, tex); }, undefined, () => {});
  });

  // Clip players sit on the page (tiny, invisible) so the browser never pauses them;
  // a watchdog restarts any that stall.
  const videoTex = [];
  let offset = 0;
  function applyClips() {
    for (let f = 0; f < 3; f++) {
      const t = videoTex[(offset + f) % clips.length];
      if (t) { setFace(f, t); hasVideo[f] = true; }
    }
    const front = clips[offset % clips.length];
    if (front && videoTex[offset % clips.length]) captionEl.textContent = front.label;
  }

  const dock = document.createElement('div');
  dock.setAttribute('aria-hidden', 'true');
  dock.style.cssText = 'position:fixed;left:0;bottom:0;width:4px;height:4px;overflow:hidden;opacity:.01;pointer-events:none;z-index:-1';
  document.body.appendChild(dock);
  const players = [];
  if (location.protocol !== 'file:') {
    clips.forEach((clip, i) => {
      const v = document.createElement('video');
      v.muted = true; v.defaultMuted = true; v.setAttribute('muted', '');
      v.loop = true; v.autoplay = true; v.setAttribute('autoplay', '');
      v.playsInline = true; v.setAttribute('playsinline', '');
      v.preload = 'auto';
      v.style.cssText = 'width:4px;height:4px';
      v.src = clip.src;
      dock.appendChild(v);
      players.push(v);
      v.addEventListener('playing', () => {
        if (videoTex[i]) return;
        const t = new THREE.VideoTexture(v);
        t.minFilter = t.magFilter = THREE.LinearFilter;
        videoTex[i] = t;
        applyClips();
      });
      v.addEventListener('ended', () => { v.currentTime = 0; v.play().catch(() => {}); });
      v.play().catch(() => {});
    });
  }
  const kick = () => players.forEach((v) => { if (v.paused || v.ended) v.play().catch(() => {}); });
  const kickTimer = setInterval(kick, 1000);
  addEventListener('pointerdown', kick);
  const onVisible = () => { if (!document.hidden) kick(); };
  document.addEventListener('visibilitychange', onVisible);
  const rotateTimer = setInterval(() => {
    if (videoTex.filter(Boolean).length > 1) {
      offset = (offset + 1) % clips.length;
      applyClips();
    }
  }, ROTATE_EVERY_MS);

  const mesh = new THREE.Mesh(abGeometry(), mats);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.rotation.set(-0.04, 0.26, 0.02);
  scene.add(mesh);

  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, {
    enableDamping: true, dampingFactor: 0.06, rotateSpeed: 0.85,
    enableZoom: false, enablePan: false,
    autoRotate: !reduceMotion, autoRotateSpeed: 1.65,
    minPolarAngle: 0.35, maxPolarAngle: 1.75,
  });
  controls.target.set(0, -0.05, 0);

  // Keep the whole AB in frame on any screen shape (phones pull the camera back).
  function size() {
    const w = box.clientWidth, h = box.clientHeight, a = w / h;
    camera.aspect = a;
    const dist = Math.max(7.4, 2.35 / (Math.tan((18 * Math.PI) / 180) * a));
    camera.position.set((-1.35 * dist) / 6.4, (0.65 * dist) / 6.4, dist);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  size();
  addEventListener('resize', size);

  function stop() {
    players.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
    dock.remove();
    clearInterval(kickTimer);
    clearInterval(rotateTimer);
    removeEventListener('pointerdown', kick);
    removeEventListener('resize', size);
    document.removeEventListener('visibilitychange', onVisible);
    renderer.setAnimationLoop(null);
    controls.dispose();
    renderer.dispose();
    box.innerHTML = '';
  }

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    if (intro.hidden) { stop(); return; }
    const t = clock.getElapsedTime();
    drawSweeps(t);
    // While leaving the intro, the AB flies toward the camera.
    if (intro.classList.contains('leaving')) {
      controls.autoRotate = false;
      camera.position.multiplyScalar(0.955);
      camera.position.y += 0.01;
    }
    // Push the latest frame of every playing clip each frame (don't wait for the browser to report new frames).
    for (const vt of videoTex) if (vt && vt.image && vt.image.readyState >= 2) vt.needsUpdate = true;
    mesh.position.y = Math.sin(t * 1.4) * 0.045;
    const k = 1 - Math.sin(t * 1.4) * 0.03;
    contact.scale.set(k, k, 1);
    controls.update();
    renderer.render(scene, camera);
  });
}

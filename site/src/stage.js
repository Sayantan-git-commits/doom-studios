// The 3D of the site. One WebGL renderer draws every picture; each [data-view] canvas gets a copy of its own.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { doom } from '../../lib3d/doom.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = t => 1 - (1 - t) ** 3, mix = (a, b, t) => a + (b - a) * t;
const INK = '#150d0f', BONE = '#f7ecd8', AMBER = '#ffa54d', BLOOD = '#5c1018';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export async function start(files, on) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.autoClear = false;
  const air = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .035).texture;
  const tex = url => new Promise((ok, no) => new THREE.TextureLoader().load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; ok(t); }, undefined, no));
  const lit = (scene, { rim = '#ff8a4a', rimPower = 4, key = 2.2, fill = .8, env = 1 } = {}) => {
    scene.environment = air; scene.environmentIntensity = env;
    for (const [c, p, at] of [['#ffffff', key, [-6, 9, 7]], ['#f3f0ff', fill, [7, 1.5, 6]], [rim, rimPower, [5, 4, -7]]]) { const l = new THREE.DirectionalLight(c, p); l.position.set(...at); scene.add(l); }
    scene.add(new THREE.AmbientLight('#ffffff', .12));
  };
  const lens = (fov, z) => { const c = new THREE.PerspectiveCamera(fov, 1, .1, 100); c.position.z = z; return c; };
  const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.letterSpacing = '.5px'; draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  await Promise.all([document.fonts.load('80px Headline'), document.fonts.load('600 30px Recursive')]).catch(() => {});

  const pointer = { x: 0, y: 0 }; addEventListener('pointermove', e => { pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  /** Pulling a picture sideways. turn() gives how far it was pulled, and slows down after the hand lets go. */
  const pull = el => { let x = 0, speed = 0, held = null; el.addEventListener('pointerdown', e => { held = e.clientX; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => { if (held === null) return; speed = (e.clientX - held) / el.clientWidth; x += speed; held = e.clientX; });
    for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, () => { held = null; }); return { turn() { if (held === null) { x += speed; speed *= .93; } return x; }, get moving() { return held !== null || Math.abs(speed) > 2e-4; } }; };
  /** 0 when the element enters from below, 1 when it has left at the top. */
  const passed = el => { const r = el.getBoundingClientRect(); return clamp((innerHeight - r.top) / (innerHeight + r.height)); };

  const make = {
    /** Doom himself. His eyes are buttons: the one on the left rewinds the page, the one on the right plays it. */
    hero(el) {
      const scene = new THREE.Scene(), cam = lens(24, 21), d = doom({ bust: true, glow: '#ff6a1a', coat: '#45080e' }); lit(scene, { rim: '#fff1d6', rimPower: 5, key: 2.6, env: 1.25 }); scene.add(d.all); d.all.position.y = 1.35;
      const eyes = {}; for (const [side, s] of [['play', 1], ['rewind', -1]]) { const at = d.head.children.find(o => o.isGroup && Math.abs(o.position.x - s * .72) < .01 && Math.abs(o.position.y - .5) < .01), lamp = at.children[1]; lamp.material = lamp.material.clone(); const hit = new THREE.Mesh(new THREE.SphereGeometry(.62, 12, 12), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(s * .76, .52, 1.2); d.head.add(hit); eyes[side] = { lamp: lamp.material, hit, glow: .8 }; }
      const ray = new THREE.Raycaster(), over = e => { const r = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const hit = ray.intersectObjects(Object.values(eyes).map(q => q.hit))[0]; return hit && Object.keys(eyes).find(k => eyes[k].hit === hit.object); };
      let hot = null, turn = -.25, nod = 0, clap = calm.matches ? 0 : 1, from = calm.matches ? -9 : performance.now() / 1000 + .15;
      el.addEventListener('pointermove', e => { hot = over(e) || null; el.style.cursor = hot ? 'pointer' : ''; }); el.addEventListener('pointerleave', () => { hot = null; });
      el.addEventListener('click', e => { const k = over(e); if (k) { from = performance.now() / 1000; on[k](); } });
      addEventListener('doom:clap', () => { from = performance.now() / 1000; });
      return { scene, cam, aspect: a => { cam.position.z = a < .8 ? 25 : 21; }, frame(t) {
        const s = t - from; clap = s < 0 ? 1 : s < .34 ? Math.sin((1 - s / .34) * Math.PI / 2) : 0; if (hot === 'play') clap = Math.max(clap, .35); d.shut(1 - clap);
        turn = mix(turn, calm.matches ? -.2 : pointer.x * .5 - .12, .07); nod = mix(nod, calm.matches ? 0 : pointer.y * .2, .07); d.head.rotation.set(nod, turn, 0);
        for (const k in eyes) { const q = eyes[k], lit = on.state() === k; q.glow = mix(q.glow, hot === k || lit ? 2.6 : .8, .15); q.lamp.emissiveIntensity = q.glow; }
      } };
    },
    /** Two lengths of film winding through the room. Every frame on them is a ready scene. */
    async film(el) {
      const scene = new THREE.Scene(), cam = lens(38, 9.5), hand = pull(el), bands = [];
      const band = (map, path, width, sense) => { const N = 260, pos = [], uv = [], col = [], idx = [], p = new THREE.Vector3(), q = new THREE.Vector3(), b = new THREE.Vector3(); let run = 0;
        for (let i = 0; i <= N; i++) { const u = i / N; path(u, p, b); if (i) run += p.distanceTo(q); q.copy(p); b.normalize().multiplyScalar(width / 2); pos.push(p.x + b.x, p.y + b.y, p.z + b.z, p.x - b.x, p.y - b.y, p.z - b.z); uv.push(run, 1, run, 0); const c = .34 + .66 * clamp((p.z + 3.6) / 5); col.push(c, c, c, c, c, c); if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } }
        const long = width * 4008 / 248; for (let i = 0; i < uv.length; i += 2) uv[i] /= long; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
        map.wrapS = THREE.RepeatWrapping; const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .5, toneMapped: false })); m.frustumCulled = false; scene.add(m); bands.push({ map, sense }); };
      const [a, c] = await Promise.all([tex(files.film1), tex(files.film2)]);
      band(a, (u, p, b) => { const x = u * 2 - 1, w = x * Math.PI * 1.15; p.set(x * 10.5, Math.sin(w) * 1.15 + .55, Math.cos(w) * 2.1 - .3); b.set(Math.sin(w * .5) * .35, 1, Math.sin(w) * .55); }, 2.1, 1);
      band(c, (u, p, b) => { const x = u * 2 - 1, w = x * Math.PI * 1.4 + 1.2; p.set(x * 11, Math.cos(w) * 1.25 - 1.0, Math.sin(w) * 2.1 - 1.9); b.set(-.25 * Math.cos(w), 1, -.6 * Math.cos(w)); }, 1.9, -1);
      const look = { x: 0, y: 0 }; return { scene, cam, aspect: a => { cam.position.z = a < 1.2 ? 12 : 9.5; }, frame() { const s = passed(el) * .55, h = hand.turn() * .32; for (const q of bands) q.map.offset.x = -(s + h) * q.sense; look.x = mix(look.x, pointer.x * .5, .05); look.y = mix(look.y, pointer.y * -.3, .05); cam.position.x = look.x; cam.position.y = look.y; cam.lookAt(0, 0, -.5); } };
    },
    /** A poster that comes apart. One of its layers is a real 3D object. */
    poster(el) {
      const scene = new THREE.Scene(), cam = lens(28, 15), hand = pull(el), all = new THREE.Group(); lit(scene, { rim: '#ffb26b' }); scene.add(all); const W = 640, H = 800, parts = {};
      const sheet = (name, order, draw) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 5), new THREE.MeshBasicMaterial({ map: paint(W, H, draw), transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false })), edge = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: BONE, transparent: true, opacity: 0 })); m.add(edge); m.renderOrder = order; edge.renderOrder = order; all.add(m); parts[name] = { o: m, order, edge, out: 0 }; };
      sheet('background', 0, (g, w, h) => { g.fillStyle = BLOOD; g.fillRect(0, 0, w, h); g.fillStyle = '#470b12'; for (let i = -6; i < 14; i++) { g.beginPath(); g.moveTo(i * 90, h); g.lineTo(i * 90 + 45, h); g.lineTo(i * 90 + 45 + 420, 0); g.lineTo(i * 90 + 420, 0); g.fill(); } });
      sheet('shape', 1, (g, w) => { g.fillStyle = AMBER; g.beginPath(); g.arc(w / 2, 330, 238, 0, 7); g.fill(); });
      const head = doom({ glow: '#ff6a1a' }); head.all.scale.setScalar(.62); head.all.position.y = .42; const holder = new THREE.Group(); holder.add(head.all); all.add(holder); parts.object = { o: holder, order: 2, out: 0 };
      sheet('words', 3, (g, w) => { g.fillStyle = BONE; g.textAlign = 'center'; g.font = '172px Headline'; g.fillText('Short film', w / 2, 640, 600); g.font = '64px Headline'; g.fillText('night at the old cinema', w / 2, 720, 560); });
      sheet('ribbon', 4, (g, w) => { g.save(); g.translate(w / 2 + 150, 92); g.rotate(.12); g.fillStyle = BONE; g.beginPath(); g.moveTo(-170, -38); g.lineTo(170, -38); g.lineTo(146, 0); g.lineTo(170, 38); g.lineTo(-170, 38); g.lineTo(-146, 0); g.fill(); g.fillStyle = INK; g.textAlign = 'center'; g.font = '46px Headline'; g.fillText('Friday, 8 pm', 0, 17); g.restore(); });
      let open = 0; return { scene, cam, aspect: a => { cam.position.z = a < 1 ? 16.5 : 13.2; }, frame(t) {
        const p = passed(el), want = ease(clamp((p - .3) / .28)) * (1 - ease(clamp((p - .86) / .14)) * .6); open = calm.matches ? 1 : mix(open, want, .12); const h = hand.turn(); all.rotation.set(mix(0, .16, open), mix(0, -.72, open) + h * 2.2, 0); all.position.x = open * .2;
        const pick = el.dataset.layer; for (const k in parts) { const q = parts[k]; q.out = mix(q.out, pick === k ? 1 : 0, .14); q.o.position.z = (q.order - 2) * mix(.02, 1.25, open) + (k === 'object' ? mix(-.2, 0, open) : 0); q.o.position.x = q.out * .9; q.o.position.y = q.out * .35; if (q.edge) { q.edge.material.opacity = open * .3 + q.out * .5; q.o.material.opacity = mix(1, pick && pick !== k ? .32 : 1, open); } }
        head.all.scale.z = mix(.18, .62, open); head.head.rotation.y = calm.matches ? 0 : Math.sin(t * .8) * .35 * open;
      } };
    },
    /** One page goes in on the left, its frames come out on the right. */
    async frames(el) {
      const scene = new THREE.Scene(), cam = lens(27, 13), all = new THREE.Group(), hand = pull(el); scene.add(all); const clapper = await tex(files.clap), strip = clapper.image, N = 10;
      const page = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 4.3), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide, map: paint(700, 860, (g, w, h) => { g.fillStyle = INK; g.fillRect(0, 0, w, h); const lines = [['<div data-duration="2"', AMBER], ['     data-width="1080"', AMBER], ['     data-height="1080">', AMBER], ['  <img id="mark"', BONE], ['       src="doom.svg">', BONE], ['</div>', AMBER], ['', BONE], ['<script>', AMBER], ['  const tl = gsap', BONE], ['    .timeline({ paused: true })', BONE], ['    .to("#mark .clapper", {', BONE], ['      rotation: 0,', BONE], ['      ease: "bounce.out"', BONE], ['    });', BONE], ['</script>', AMBER]]; g.font = '34px ui-monospace, Consolas, monospace'; lines.forEach(([s, c], i) => { g.fillStyle = c; g.fillText(s, 48, 92 + i * 50); }); }) }));
      page.position.set(-5.2, 0, 0); page.rotation.y = .5; all.add(page); const cards = [];
      for (let i = 0; i < N; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.9), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide, transparent: true, map: paint(460, 580, (g, w, h) => { g.fillStyle = INK; g.fillRect(0, 0, w, h); g.fillStyle = i % 2 ? AMBER : '#ffb469'; g.fillRect(30, 60, w - 60, w - 60); g.drawImage(strip, i * 160, 0, 160, 160, 60, 90, w - 120, w - 120); g.fillStyle = BONE; g.font = '600 34px Recursive'; g.fillText('Frame ' + (i * 6 + 1), 34, h - 50); }) })); m.renderOrder = i; all.add(m); cards.push(m); }
      let out = 0; return { scene, cam, aspect: a => { all.position.x = a < 1.5 ? .25 : 0; all.scale.setScalar(a < 1.5 ? .37 * a : a < 2 ? .8 : 1); }, frame() {
        out = calm.matches ? 1 : mix(out, clamp((passed(el) - .2) / .26), .12); all.rotation.y = hand.turn() * 1.6 + pointer.x * .05;
        cards.forEach((m, i) => { const k = ease(clamp(out * 1.9 - i / N * .9)), a = (N - 1 - i) / (N - 1); m.position.set(mix(-5.1, mix(-2.1, 5.6, 1 - a), k), Math.sin((1 - a) * Math.PI) * .5 * k, mix(-.1, mix(-2.6, 1.3, 1 - a), k)); m.rotation.y = mix(.5, -.62, k); m.material.opacity = clamp(k * 4); });
      } };
    },
    /** Doom watches a film and turns to the mistake that is being read. */
    watcher(el) {
      const scene = new THREE.Scene(), cam = lens(24, 20), d = doom({ bust: true, glow: '#ff6a1a', coat: '#45080e' }); lit(scene, { rim: '#fff1d6', rimPower: 5, key: 2.6, env: 1.25 }); scene.add(d.all); d.all.position.y = 1.35; let turn = -.5, nod = 0, was = '', from = -9;
      return { scene, cam, aspect() {}, frame(t) { const n = +(el.dataset.finding ?? 0), k = el.dataset.finding ?? ''; if (k !== was) { was = k; if (!calm.matches) from = t; } const s = t - from; d.shut(s < .5 ? 1 - Math.sin(clamp(s / .5) * Math.PI) * .8 : 1); turn = mix(turn, -.62, .08); nod = mix(nod, -.16 + n * .13, .1); d.head.rotation.set(nod, turn, 0); } };
    }
  };

  const views = []; let W = 0, H = 0;
  const fit = () => { const ratio = Math.min(devicePixelRatio || 1, innerWidth < 760 ? 1.5 : 1.75); W = H = 0; for (const v of views) { v.w = Math.max(1, Math.round(v.el.clientWidth * ratio)); v.h = Math.max(1, Math.round(v.el.clientHeight * ratio)); v.el.width = v.w; v.el.height = v.h; v.cam.aspect = v.w / v.h; v.aspect(v.cam.aspect); v.cam.updateProjectionMatrix(); W = Math.max(W, v.w); H = Math.max(H, v.h); } renderer.setSize(W, H, false); };
  const draw = (v, t) => { v.frame(t); renderer.setViewport(0, 0, v.w, v.h); renderer.setScissor(0, 0, v.w, v.h); renderer.setScissorTest(true); renderer.clear(); renderer.render(v.scene, v.cam); v.pen.clearRect(0, 0, v.w, v.h); v.pen.drawImage(renderer.domElement, 0, H - v.h, v.w, v.h, 0, 0, v.w, v.h); if (!v.ready) { v.ready = true; v.el.classList.add('is-drawn'); } };
  const seen = new IntersectionObserver(list => { for (const e of list) { const v = views.find(q => q.el === e.target); if (v) v.on = e.isIntersecting; } }, { rootMargin: '10% 0px' });
  const els = [...document.querySelectorAll('canvas[data-view]')];
  for (const el of els) { const v = { ...await make[el.dataset.view](el), el, pen: el.getContext('2d') }; views.push(v); fit(); seen.observe(el); if (views.length === 1) { v.on = true; draw(v, performance.now() / 1000); } await new Promise(r => setTimeout(r)); }
  let late; new ResizeObserver(() => { clearTimeout(late); late = setTimeout(fit, 120); }).observe(document.body);
  const loop = now => { requestAnimationFrame(loop); if (document.hidden) return; for (const v of views) if (v.on) draw(v, now / 1000); }; requestAnimationFrame(loop);
  return { views, renderer };
}

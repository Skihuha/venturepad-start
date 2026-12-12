// ── WovenCanvas: the moving particle network behind the homepage hero ─────────
// A knot of points that drifts and pushes away from the pointer (mouse or finger),
// then settles back. Used on the homepage hero and as the fallback background in
// the signed-in app. Lazy-load it (it pulls in three.js).
//
// Kept light for phones: fewer points on small screens, the pixel ratio is capped,
// it only animates while on screen and the tab is visible, and with "reduce
// motion" it draws one still frame.
import { useEffect, useRef } from "react";
import * as THREE from "three";

const BRAND_GREEN = 0x7ed957;

export const WovenCanvas = ({ className = "absolute inset-0 z-0 pointer-events-none", dark }: { className?: string; dark?: boolean }) => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // No WebGL: the page just shows its plain background.
    }

    const size = () => ({ w: mount.clientWidth || window.innerWidth, h: mount.clientHeight || window.innerHeight });
    let { w, h } = size();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, w / h, 0.1, 1000);
    camera.position.z = w < 640 ? 6.5 : 5; // pull back on phones so the knot fits
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.style.display = "block";
    mount.appendChild(renderer.domElement);

    const isDark = dark ?? document.documentElement.classList.contains("dark");
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    const count = w < 768 ? 9000 : 30000;
    const positions = new Float32Array(count * 3);
    const origin = new Float32Array(count * 3);
    const velocity = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const knot = new THREE.TorusKnotGeometry(1.8, 0.6, 200, 32);
    const src = knot.attributes.position;
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const v = i % src.count;
      const ix = i * 3;
      positions[ix] = origin[ix] = src.getX(v);
      positions[ix + 1] = origin[ix + 1] = src.getY(v);
      positions[ix + 2] = origin[ix + 2] = src.getZ(v);
      const r = Math.random();
      if (r > 0.8) color.setHex(BRAND_GREEN);
      else if (r > 0.4) color.setHex(isDark ? 0x6b7280 : 0x0f1419);
      else color.setHex(isDark ? 0x2a313b : 0xd1d5db);
      colors[ix] = color.r; colors[ix + 1] = color.g; colors[ix + 2] = color.b;
    }
    knot.dispose();

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: w < 640 ? 0.028 : 0.02,
      vertexColors: true,
      blending: isDark ? THREE.AdditiveBlending : THREE.NormalBlending,
      transparent: true,
      opacity: isDark ? 0.7 : 0.8,
    });
    const points = new THREE.Points(geometry, material);
    scene.add(points);

    // Pointer in world units, relative to this canvas. Far away until the user moves.
    let mx = 99, my = 99;
    const setPointer = (clientX: number, clientY: number) => {
      const r = mount.getBoundingClientRect();
      mx = (((clientX - r.left) / r.width) * 2 - 1) * 4;
      my = (-((clientY - r.top) / r.height) * 2 + 1) * 4;
    };
    const onMouse = (e: MouseEvent) => setPointer(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => { if (e.touches.length) setPointer(e.touches[0].clientX, e.touches[0].clientY); };

    let t0 = performance.now();   // seconds since start() (THREE.Clock is deprecated)
    let frame = 0;
    let running = false;

    const step = () => {
      const t = (performance.now() - t0) / 1000;
      for (let i = 0; i < count; i++) {
        const ix = i * 3, iy = ix + 1, iz = ix + 2;
        const px = positions[ix], py = positions[iy], pz = positions[iz];
        let vx = velocity[ix], vy = velocity[iy], vz = velocity[iz];
        const dx = px - mx, dy = py - my, dz = pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 4) {
          const d = Math.sqrt(d2) || 1e-6;
          const f = ((2 - d) * 0.015) / d;
          vx += dx * f; vy += dy * f; vz += dz * f;
        }
        vx = (vx + (origin[ix] - px) * 0.001) * 0.92;
        vy = (vy + (origin[iy] - py) * 0.001) * 0.92;
        vz = (vz + (origin[iz] - pz) * 0.001) * 0.92;
        positions[ix] = px + vx; positions[iy] = py + vy; positions[iz] = pz + vz;
        velocity[ix] = vx; velocity[iy] = vy; velocity[iz] = vz;
      }
      geometry.attributes.position.needsUpdate = true;
      points.rotation.y = t * 0.08;
      points.rotation.x = t * 0.02;
      renderer.render(scene, camera);
    };
    const loop = () => { step(); frame = requestAnimationFrame(loop); };
    const start = () => { if (!running && !reduceMotion) { running = true; t0 = performance.now(); frame = requestAnimationFrame(loop); } };
    const stop = () => { running = false; cancelAnimationFrame(frame); };

    let onScreen = true;
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (onScreen && !document.hidden) start(); else stop();
    });
    io.observe(mount);
    const onVisibility = () => { if (document.hidden) stop(); else if (onScreen) start(); };
    document.addEventListener("visibilitychange", onVisibility);

    const onResize = () => {
      ({ w, h } = size());
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (!running) renderer.render(scene, camera);
    };
    window.addEventListener("resize", onResize);

    if (reduceMotion) renderer.render(scene, camera);
    else {
      window.addEventListener("mousemove", onMouse, { passive: true });
      window.addEventListener("touchstart", onTouch, { passive: true });
      window.addEventListener("touchmove", onTouch, { passive: true });
      start();
    }

    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mousemove", onMouse);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [dark]);

  return <div ref={mountRef} aria-hidden className={className} />;
};

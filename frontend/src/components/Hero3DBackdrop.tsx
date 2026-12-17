import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useTheme } from "../context/ThemeContext";

export function Hero3DBackdrop() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let frameId = 0;
    let isVisible = true;
    const disposables: Array<{ dispose: () => void }> = [];

    try {
      const width = host.clientWidth || 960;
      const height = host.clientHeight || 420;
      const isMobile = width < 640;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(isMobile ? 54 : 45, width / height, 0.1, 60);
      camera.position.set(0, 0, isMobile ? 9.2 : 8.5);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75));
      renderer.setSize(width, height);
      host.innerHTML = "";
      host.appendChild(renderer.domElement);

      const isDark = theme === "dark";
      const light1 = new THREE.PointLight(0x8b5cf6, isDark ? 16 : 9, 25);
      light1.position.set(5, 3, 5);
      const light2 = new THREE.PointLight(0x38bdf8, isDark ? 12 : 7, 25);
      light2.position.set(-5, -3, 4);
      scene.add(new THREE.AmbientLight(0xffffff, isDark ? 0.55 : 0.85), light1, light2);

      // Left & right floating 3D crystalline prisms + orbital arcs
      const stageGroup = new THREE.Group();
      scene.add(stageGroup);

      const crystalGeo = new THREE.OctahedronGeometry(0.95, 0);
      const crystalMat = new THREE.MeshPhysicalMaterial({
        color: isDark ? 0x6d28d9 : 0x8b5cf6,
        emissive: isDark ? 0x3b0764 : 0x6366f1,
        emissiveIntensity: isDark ? 0.35 : 0.12,
        metalness: 0.25,
        roughness: 0.12,
        transparent: true,
        opacity: isDark ? 0.34 : 0.18,
        clearcoat: 1,
      });
      const wireMat = new THREE.LineBasicMaterial({
        color: isDark ? 0xa78bfa : 0x7c3aed,
        transparent: true,
        opacity: isDark ? 0.42 : 0.25,
      });
      const crystalEdges = new THREE.EdgesGeometry(crystalGeo);
      disposables.push(crystalGeo, crystalMat, wireMat, crystalEdges);

      const leftCrystal = new THREE.Group();
      leftCrystal.add(new THREE.Mesh(crystalGeo, crystalMat), new THREE.LineSegments(crystalEdges, wireMat));
      leftCrystal.position.set(isMobile ? -1.65 : -4.35, isMobile ? 1.55 : 0.55, -0.8);
      leftCrystal.scale.setScalar(isMobile ? 0.68 : 0.92);

      const rightCrystal = new THREE.Group();
      rightCrystal.add(new THREE.Mesh(crystalGeo, crystalMat), new THREE.LineSegments(crystalEdges, wireMat));
      rightCrystal.position.set(isMobile ? 1.7 : 4.45, isMobile ? -1.45 : -0.45, -1.1);
      rightCrystal.scale.setScalar(isMobile ? 0.74 : 1.08);

      const orbitGeo = new THREE.TorusGeometry(2.85, 0.012, 12, 96);
      const orbitMat = new THREE.MeshBasicMaterial({
        color: isDark ? 0x6366f1 : 0x818cf8,
        transparent: true,
        opacity: isDark ? 0.22 : 0.15,
      });
      const orbitRing = new THREE.Mesh(orbitGeo, orbitMat);
      orbitRing.rotation.x = Math.PI * 0.38;
      orbitRing.rotation.y = -Math.PI * 0.14;
      orbitRing.position.set(0, 0, -2.5);
      orbitRing.scale.setScalar(isMobile ? 0.72 : 1);

      stageGroup.add(leftCrystal, rightCrystal, orbitRing);
      disposables.push(orbitGeo, orbitMat);

      // Rising antigravity dust motes (lighter count on mobile)
      const moteCount = isMobile ? 48 : 90;
      const motePositions = new Float32Array(moteCount * 3);
      for (let i = 0; i < moteCount; i++) {
        motePositions[i * 3] = (Math.random() - 0.5) * 14;
        motePositions[i * 3 + 1] = (Math.random() - 0.5) * 6;
        motePositions[i * 3 + 2] = (Math.random() - 0.5) * 5 - 1.5;
      }
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
      const moteMat = new THREE.PointsMaterial({
        size: 0.06,
        color: isDark ? 0x93c5fd : 0x6366f1,
        transparent: true,
        opacity: isDark ? 0.55 : 0.32,
      });
      const motes = new THREE.Points(moteGeo, moteMat);
      stageGroup.add(motes);
      disposables.push(moteGeo, moteMat);

      const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
      const handlePointer = (ev: PointerEvent) => {
        const rect = host.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        pointer.tx = ((ev.clientX - rect.left) / rect.width - 0.5) * 2;
        pointer.ty = ((ev.clientY - rect.top) / rect.height - 0.5) * 2;
      };
      window.addEventListener("pointermove", handlePointer, { passive: true });

      let currentIsMobile = isMobile;
      let leftBaseY = isMobile ? 1.55 : 0.55;
      let rightBaseY = isMobile ? -1.45 : -0.45;

      const handleResize = () => {
        if (!host || !renderer) return;
        const w = host.clientWidth || 960;
        const h = host.clientHeight || 420;
        const mob = w < 640;
        currentIsMobile = mob;
        leftBaseY = mob ? 1.55 : 0.55;
        rightBaseY = mob ? -1.45 : -0.45;

        camera.fov = mob ? 54 : 45;
        camera.aspect = w / h;
        camera.position.z = mob ? 9.2 : 8.5;
        camera.updateProjectionMatrix();

        leftCrystal.position.x = mob ? -1.65 : -4.35;
        leftCrystal.scale.setScalar(mob ? 0.68 : 0.92);
        rightCrystal.position.x = mob ? 1.7 : 4.45;
        rightCrystal.scale.setScalar(mob ? 0.74 : 1.08);
        orbitRing.scale.setScalar(mob ? 0.72 : 1);

        renderer.setSize(w, h);
      };
      window.addEventListener("resize", handleResize);

      const observer = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0.05 }
      );
      observer.observe(host);

      const clock = new THREE.Clock();
      const tick = () => {
        if (isVisible && !document.hidden) {
          const t = clock.getElapsedTime();
          pointer.x += (pointer.tx - pointer.x) * 0.05;
          pointer.y += (pointer.ty - pointer.y) * 0.05;

          const idleTiltY = currentIsMobile ? Math.sin(t * 0.5) * 0.08 : 0;
          const idleTiltX = currentIsMobile ? Math.cos(t * 0.4) * 0.05 : 0;
          stageGroup.rotation.y = pointer.x * 0.09 + idleTiltY;
          stageGroup.rotation.x = -pointer.y * 0.06 + idleTiltX;

          leftCrystal.rotation.x = t * 0.28;
          leftCrystal.rotation.y = t * 0.36;
          leftCrystal.position.y = leftBaseY + Math.sin(t * 1.1) * 0.22;

          rightCrystal.rotation.x = -t * 0.22;
          rightCrystal.rotation.y = -t * 0.31;
          rightCrystal.position.y = rightBaseY + Math.cos(t * 0.95) * 0.24;

          orbitRing.rotation.z = t * 0.14;
          motes.rotation.y = t * 0.03;

          renderer?.render(scene, camera);
        }
        frameId = window.requestAnimationFrame(tick);
      };
      frameId = window.requestAnimationFrame(tick);

      return () => {
        observer.disconnect();
        window.removeEventListener("pointermove", handlePointer);
        window.removeEventListener("resize", handleResize);
        window.cancelAnimationFrame(frameId);
        for (const d of disposables) {
          d.dispose();
        }
        renderer?.dispose();
        if (host) {
          host.innerHTML = "";
        }
      };
    } catch {
      return;
    }
  }, [theme]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-90"
    />
  );
}

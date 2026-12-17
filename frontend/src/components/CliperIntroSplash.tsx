import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { Play, Scissors, Sparkles, X } from "lucide-react";

interface CliperIntroSplashProps {
  open: boolean;
  onComplete: () => void;
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.28, "rgba(196, 181, 253, 0.85)");
    grad.addColorStop(0.65, "rgba(99, 102, 241, 0.28)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function CliperIntroSplash({ open, onComplete }: CliperIntroSplashProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const brandLettersRef = useRef<HTMLDivElement | null>(null);
  const subtitleRef = useRef<HTMLParagraphElement | null>(null);
  const badgeRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const exitingRef = useRef(false);

  const triggerExit = () => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    const overlay = overlayRef.current;
    if (!overlay) {
      onCompleteRef.current();
      return;
    }
    gsap.killTweensOf(overlay);
    gsap.to(overlay, {
      opacity: 0,
      scale: 1.04,
      duration: 0.45,
      ease: "power3.inOut",
      onComplete: () => onCompleteRef.current(),
    });
  };

  useEffect(() => {
    if (!open) return;
    exitingRef.current = false;
    setWebglFailed(false);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      onCompleteRef.current();
      return;
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener("keydown", handleKey);

    const host = canvasHostRef.current;
    const overlay = overlayRef.current;
    if (!host || !overlay) {
      return () => window.removeEventListener("keydown", handleKey);
    }

    let renderer: THREE.WebGLRenderer | null = null;
    let frameId = 0;
    const disposables: Array<{ dispose: () => void }> = [];

    try {
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      const aspect = width / Math.max(1, height);
      const isCompact = width < 768;
      const targetRigScale = aspect < 1 ? Math.max(0.62, Math.min(0.95, aspect * 1.18)) : 1;

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x030712, 0.055);

      const camera = new THREE.PerspectiveCamera(aspect < 0.7 ? 58 : 52, aspect, 0.1, 120);
      camera.position.set(0, 0.35, isCompact ? 13.0 : 11.5);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: isCompact ? "default" : "high-performance",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCompact ? 1.5 : 2));
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.25;
      host.innerHTML = "";
      host.appendChild(renderer.domElement);

      // Studio 3-point neon lighting
      const ambient = new THREE.AmbientLight(0x8b5cf6, 0.7);
      const keyLight = new THREE.PointLight(0xa855f7, 38, 30, 1.6);
      keyLight.position.set(4.5, 4.2, 5.5);
      const rimLight = new THREE.PointLight(0x38bdf8, 34, 30, 1.6);
      rimLight.position.set(-5.2, -3.4, 4.0);
      const coreLight = new THREE.PointLight(0x6366f1, 22, 18, 1.5);
      coreLight.position.set(0, 0, 2.2);
      scene.add(ambient, keyLight, rimLight, coreLight);

      // Antigravity starfield & orbital vortex particles (scaled for mobile 60fps)
      const particleCount = isCompact ? 700 : 1350;
      const positions = new Float32Array(particleCount * 3);
      const colors = new Float32Array(particleCount * 3);
      const cViolet = new THREE.Color(0x8b5cf6);
      const cIndigo = new THREE.Color(0x6366f1);
      const cCyan = new THREE.Color(0x38bdf8);

      for (let i = 0; i < particleCount; i++) {
        const radius = 2.1 + Math.pow(Math.random(), 0.75) * 10.5;
        const theta = Math.random() * Math.PI * 2;
        const phi = (Math.random() - 0.5) * Math.PI * 0.85;
        positions[i * 3] = Math.cos(theta) * Math.cos(phi) * radius;
        positions[i * 3 + 1] = Math.sin(phi) * radius * 0.58 + (Math.random() - 0.5) * 1.4;
        positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * radius - 1.2;

        const pick = Math.random();
        const col = pick < 0.45 ? cViolet : pick < 0.8 ? cIndigo : cCyan;
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }

      const particleGeo = new THREE.BufferGeometry();
      particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      particleGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const spriteTex = createGlowSpriteTexture();
      const particleMat = new THREE.PointsMaterial({
        size: isCompact ? 0.17 : 0.14,
        map: spriteTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const particleCloud = new THREE.Points(particleGeo, particleMat);
      scene.add(particleCloud);
      disposables.push(particleGeo, particleMat, spriteTex);

      // Central antigravity rig
      const rigGroup = new THREE.Group();
      scene.add(rigGroup);

      // Outer & inner precision gyroscope rings
      const outerRingGeo = new THREE.TorusGeometry(2.45, 0.022, 20, 120);
      const outerRingMat = new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0x6d28d9,
        emissiveIntensity: 1.4,
        metalness: 0.9,
        roughness: 0.18,
      });
      const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
      outerRing.rotation.x = Math.PI * 0.34;
      outerRing.rotation.y = Math.PI * 0.14;

      const midRingGeo = new THREE.TorusGeometry(1.92, 0.018, 16, 100);
      const midRingMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.35,
        metalness: 0.9,
        roughness: 0.2,
      });
      const midRing = new THREE.Mesh(midRingGeo, midRingMat);
      midRing.rotation.x = -Math.PI * 0.28;
      midRing.rotation.z = Math.PI * 0.22;

      const innerRingGeo = new THREE.TorusGeometry(1.42, 0.015, 16, 88);
      const innerRingMat = new THREE.MeshStandardMaterial({
        color: 0x818cf8,
        emissive: 0x4f46e5,
        emissiveIntensity: 1.2,
        metalness: 0.85,
        roughness: 0.2,
      });
      const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
      innerRing.rotation.y = Math.PI * 0.4;

      rigGroup.add(outerRing, midRing, innerRing);
      disposables.push(outerRingGeo, outerRingMat, midRingGeo, midRingMat, innerRingGeo, innerRingMat);

      // 3 Floating Clip Shards (start joined as one crystalline cinema timeline slab, then slice apart!)
      const shardSpecs = [
        { width: 0.86, baseX: -0.96, targetX: -1.48, targetY: 0.34, targetZ: 0.45, rotZ: 0.14, color: 0x7c3aed },
        { width: 0.94, baseX: 0.0, targetX: 0.0, targetY: -0.08, targetZ: 0.85, rotZ: -0.06, color: 0x4f46e5 },
        { width: 0.86, baseX: 0.96, targetX: 1.48, targetY: -0.34, targetZ: 0.3, rotZ: -0.16, color: 0x2563eb },
      ];

      const shardGeoList: THREE.BufferGeometry[] = [];
      const shardMeshes: THREE.Group[] = [];

      const frameMat = new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        emissive: 0x312e81,
        emissiveIntensity: 0.45,
        metalness: 0.35,
        roughness: 0.14,
        transmission: 0.42,
        thickness: 0.6,
        ior: 1.48,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
      });
      disposables.push(frameMat);

      for (const spec of shardSpecs) {
        const shardGroup = new THREE.Group();
        shardGroup.position.set(spec.baseX, 0, 0);

        const slabGeo = new THREE.BoxGeometry(spec.width, 0.72, 0.16);
        const slab = new THREE.Mesh(slabGeo, frameMat);

        const edgeGeo = new THREE.EdgesGeometry(slabGeo);
        const edgeMat = new THREE.LineBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: 0.95,
        });
        const wireframe = new THREE.LineSegments(edgeGeo, edgeMat);

        // Glowing miniature clip timeline stripe on each slab face
        const barGeo = new THREE.BoxGeometry(spec.width * 0.72, 0.075, 0.19);
        const barMat = new THREE.MeshStandardMaterial({
          color: 0xe0e7ff,
          emissive: spec.color,
          emissiveIntensity: 2.2,
          roughness: 0.2,
        });
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.y = -0.12;

        shardGroup.add(slab, wireframe, bar);
        rigGroup.add(shardGroup);
        shardMeshes.push(shardGroup);
        shardGeoList.push(slabGeo, edgeGeo, barGeo);
        disposables.push(slabGeo, edgeGeo, edgeMat, barGeo, barMat);
      }

      // Precision laser cut blade + shockwave pulse ring
      const laserGeo = new THREE.PlaneGeometry(0.045, 3.6);
      const laserMat = new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const laserBlade = new THREE.Mesh(laserGeo, laserMat);
      laserBlade.rotation.z = -0.18;
      laserBlade.position.set(-0.48, 0, 0.45);
      rigGroup.add(laserBlade);
      disposables.push(laserGeo, laserMat);

      const pulseGeo = new THREE.RingGeometry(0.45, 0.56, 72);
      const pulseMat = new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
      rigGroup.add(pulseRing);
      disposables.push(pulseGeo, pulseMat);

      // Smooth pointer parallax
      const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
      const handlePointerMove = (ev: PointerEvent) => {
        pointer.tx = (ev.clientX / window.innerWidth - 0.5) * 2;
        pointer.ty = (ev.clientY / window.innerHeight - 0.5) * 2;
      };
      window.addEventListener("pointermove", handlePointerMove, { passive: true });

      const handleResize = () => {
        if (!host || !renderer) return;
        const w = host.clientWidth || window.innerWidth;
        const h = host.clientHeight || window.innerHeight;
        const nextAspect = w / Math.max(1, h);
        camera.fov = nextAspect < 0.7 ? 58 : 52;
        camera.aspect = nextAspect;
        camera.updateProjectionMatrix();
        const nextScale = nextAspect < 1 ? Math.max(0.62, Math.min(0.95, nextAspect * 1.18)) : 1;
        rigGroup.scale.setScalar(nextScale);
        renderer.setSize(w, h);
      };
      window.addEventListener("resize", handleResize);

      // Master GSAP 3D + HUD Choreography (~3.45s total)
      const tl = gsap.timeline({
        onComplete: () => triggerExit(),
      });

      // Stage 1 (0s - 1.1s): Deep-space swoop + monolith awakening
      tl.fromTo(
        rigGroup.scale,
        { x: 0.42 * targetRigScale, y: 0.42 * targetRigScale, z: 0.42 * targetRigScale },
        { x: targetRigScale, y: targetRigScale, z: targetRigScale, duration: 1.05, ease: "power3.out" },
        0
      );
      tl.to(
        camera.position,
        { x: 0, y: 0.08, z: aspect < 1 ? 6.4 : 5.7, duration: 1.15, ease: "power3.out" },
        0
      );
      tl.to(
        rigGroup.rotation,
        { y: Math.PI * 0.12, x: -0.08, duration: 1.1, ease: "power2.out" },
        0
      );

      // Stage 2 (1.05s - 1.85s): Laser cut slice + shockwave + antigravity shard separation
      tl.to(laserMat, { opacity: 0.95, duration: 0.14, ease: "power2.out" }, 1.05);
      tl.to(laserBlade.position, { x: 0.52, duration: 0.36, ease: "power2.inOut" }, 1.08);
      tl.to(laserMat, { opacity: 0, duration: 0.25, ease: "power2.in" }, 1.4);

      tl.fromTo(
        pulseRing.scale,
        { x: 0.4, y: 0.4, z: 0.4 },
        { x: 5.8, y: 5.8, z: 5.8, duration: 0.85, ease: "power2.out" },
        1.16
      );
      tl.fromTo(
        pulseMat,
        { opacity: 0.95 },
        { opacity: 0, duration: 0.85, ease: "power2.out" },
        1.16
      );

      shardMeshes.forEach((shard, idx) => {
        const spec = shardSpecs[idx];
        tl.to(
          shard.position,
          {
            x: spec.targetX,
            y: spec.targetY,
            z: spec.targetZ,
            duration: 0.95,
            ease: "expo.out",
          },
          1.22 + idx * 0.04
        );
        tl.to(
          shard.rotation,
          {
            z: spec.rotZ,
            y: idx === 1 ? 0.12 : idx === 0 ? 0.28 : -0.28,
            duration: 0.95,
            ease: "expo.out",
          },
          1.22 + idx * 0.04
        );
      });

      // Stage 3 (1.45s - 2.65s): Sculpted Brand Reveal + Progress Hairline
      if (progressBarRef.current) {
        tl.fromTo(
          progressBarRef.current,
          { scaleX: 0 },
          { scaleX: 1, duration: 3.35, ease: "none" },
          0
        );
      }
      if (badgeRef.current) {
        tl.fromTo(
          badgeRef.current,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.55, ease: "power3.out" },
          1.35
        );
      }
      if (brandLettersRef.current) {
        tl.fromTo(
          brandLettersRef.current,
          { opacity: 0, scale: 0.86, letterSpacing: "0.45em", filter: "blur(10px)" },
          {
            opacity: 1,
            scale: 1,
            letterSpacing: "0.14em",
            filter: "blur(0px)",
            duration: 0.8,
            ease: "expo.out",
          },
          1.45
        );
      }
      if (subtitleRef.current) {
        tl.fromTo(
          subtitleRef.current,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.55, ease: "power2.out" },
          1.78
        );
      }

      // Stage 4 (2.75s - 3.4s): Portal Fly-Through into the Studio
      tl.to(
        camera.position,
        { z: 1.15, y: 0, duration: 0.72, ease: "power3.in" },
        2.72
      );
      if (titleWrapRef.current) {
        tl.to(
          titleWrapRef.current,
          { scale: 1.09, opacity: 0, duration: 0.5, ease: "power2.in" },
          2.85
        );
      }

      const clock = new THREE.Clock();
      const renderLoop = () => {
        const elapsed = clock.getElapsedTime();
        pointer.x += (pointer.tx - pointer.x) * 0.06;
        pointer.y += (pointer.ty - pointer.y) * 0.06;

        particleCloud.rotation.y = elapsed * 0.065 + pointer.x * 0.14;
        particleCloud.rotation.x = Math.sin(elapsed * 0.25) * 0.08 + pointer.y * 0.1;

        outerRing.rotation.z = elapsed * 0.42;
        midRing.rotation.y = -elapsed * 0.55;
        innerRing.rotation.x = elapsed * 0.65;

        rigGroup.position.y = Math.sin(elapsed * 1.6) * 0.09 - pointer.y * 0.18;
        rigGroup.position.x = Math.cos(elapsed * 0.9) * (isCompact ? 0.07 : 0.02) + pointer.x * 0.22;

        shardMeshes.forEach((mesh, idx) => {
          mesh.position.y += Math.sin(elapsed * 2.1 + idx * 1.4) * 0.0018;
        });

        renderer?.render(scene, camera);
        frameId = window.requestAnimationFrame(renderLoop);
      };
      frameId = window.requestAnimationFrame(renderLoop);

      return () => {
        window.removeEventListener("keydown", handleKey);
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("resize", handleResize);
        window.cancelAnimationFrame(frameId);
        tl.kill();
        for (const d of disposables) {
          d.dispose();
        }
        renderer?.dispose();
        if (host) {
          host.innerHTML = "";
        }
      };
    } catch {
      // Graceful CSS 3D fallback if WebGL is unavailable on device
      setWebglFailed(true);
      const fallbackTimer = window.setTimeout(() => triggerExit(), 2400);
      return () => {
        window.removeEventListener("keydown", handleKey);
        window.clearTimeout(fallbackTimer);
      };
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Cliper 3D Studio Opening"
      className="fixed inset-0 z-50 flex h-[100dvh] touch-none flex-col items-center justify-center overflow-hidden bg-slate-950 text-white"
    >
      {/* Radial aurora ambient glow behind the WebGL stage */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(124,58,237,0.22),rgba(37,99,235,0.12)_42%,rgba(2,6,23,0.98)_78%)]"
      />

      {/* Real-time Three.js 3D canvas */}
      <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" />

      {/* Center HUD Wordmark & Telemetry */}
      <div
        ref={titleWrapRef}
        className="pointer-events-none relative z-10 flex flex-col items-center px-6 text-center select-none"
      >
        <div
          ref={badgeRef}
          className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-400/35 bg-slate-900/75 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-violet-200 shadow-lg shadow-violet-950/50 backdrop-blur-md"
        >
          <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
          <span>Antigravity 3D Engine</span>
        </div>

        <div
          ref={brandLettersRef}
          className={`flex items-center gap-3 text-4xl font-extrabold tracking-[0.14em] sm:text-6xl ${
            webglFailed ? "animate-pulse" : ""
          }`}
        >
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-indigo-500 to-cyan-400 shadow-xl shadow-violet-600/40 sm:h-14 sm:w-14">
            <Scissors className="h-6 w-6 text-white sm:h-7 sm:w-7" />
          </span>
          <span className="bg-gradient-to-r from-white via-violet-200 to-cyan-200 bg-clip-text text-transparent drop-shadow-[0_4px_28px_rgba(139,92,246,0.45)]">
            CLIPER
          </span>
        </div>

        <p
          ref={subtitleRef}
          className="mt-4 max-w-[90vw] text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-300 sm:text-sm sm:tracking-[0.28em]"
        >
          4K Studio Precision • Zero Watermarks
        </p>
      </div>

      {/* Skip control (safe-area aware + 44px+ mobile hit target) */}
      <button
        type="button"
        onClick={triggerExit}
        aria-label="Skip 3D intro"
        className="absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] z-20 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/15 bg-slate-900/75 px-4 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-md transition hover:border-violet-400/50 hover:bg-slate-800/90 hover:text-white active:scale-95"
      >
        <Play className="h-3.5 w-3.5 fill-current text-violet-400" />
        <span>Skip Intro</span>
        <X className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {/* Bottom laser progress hairline */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-1 bg-slate-900/90">
        <div
          ref={progressBarRef}
          className="h-full w-full origin-left bg-gradient-to-r from-violet-500 via-indigo-400 to-cyan-400"
        />
      </div>
    </div>
  );
}

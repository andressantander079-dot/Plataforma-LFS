"use client";

import { Component, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, ContactShadows, OrbitControls } from "@react-three/drei";
import * as THREE from "three";

/**
 * Genera en memoria una textura oficial de pelota de voleibol con paneles
 * estilizados en la paleta institucional FVF (#1A2A44, #F97316, #F8FAFC)
 * más un mapa de relieve (bumpMap) para simular costuras y micro-textura de cuero.
 */
function crearTexturasPelotaVoley(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const width = 512;
  const height = 256;

  // --- Textura de color ---
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Base blanca perla
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, width, height);

  // Bandas helicoidales estilo pelota FIVB profesional (azul marino + naranja + blanco)
  const franjas = [
    { color: "#1A2A44", xStart: 0, ancho: width / 6 },
    { color: "#F97316", xStart: width / 6, ancho: width / 6 },
    { color: "#F8FAFC", xStart: (width / 6) * 2, ancho: width / 6 },
    { color: "#1A2A44", xStart: (width / 6) * 3, ancho: width / 6 },
    { color: "#F97316", xStart: (width / 6) * 4, ancho: width / 6 },
    { color: "#F8FAFC", xStart: (width / 6) * 5, ancho: width / 6 },
  ];

  for (const f of franjas) {
    ctx.beginPath();
    for (let y = 0; y <= height; y += 8) {
      const onda = Math.sin((y / height) * Math.PI * 2) * 29;
      const x = f.xStart + onda;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let y = height; y >= 0; y -= 8) {
      const onda = Math.sin((y / height) * Math.PI * 2) * 29;
      const x = f.xStart + f.ancho + onda;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = f.color;
    ctx.fill();

    // Costura sutil entre paneles
    ctx.strokeStyle = "rgba(15, 23, 42, 0.35)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Envoltura del borde izquierdo para continuidad 360°
  ctx.save();
  ctx.beginPath();
  for (let y = 0; y <= height; y += 8) {
    const onda = Math.sin((y / height) * Math.PI * 2) * 29;
    const x = onda - width / 6;
    if (y === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let y = height; y >= 0; y -= 8) {
    const onda = Math.sin((y / height) * Math.PI * 2) * 29;
    const x = onda;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "#F8FAFC";
  ctx.fill();
  ctx.restore();

  // Líneas transversales de los paneles internos
  ctx.strokeStyle = "rgba(15, 23, 42, 0.22)";
  ctx.lineWidth = 2;
  for (const yRatio of [0.28, 0.5, 0.72]) {
    ctx.beginPath();
    for (let x = 0; x <= width; x += 12) {
      const y = height * yRatio + Math.cos((x / width) * Math.PI * 6) * 10;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Sello FVF sobre dos paneles claros
  ctx.save();
  ctx.fillStyle = "#1A2A44";
  ctx.font = "900 18px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FVF", (width / 6) * 2.5, height * 0.5);
  ctx.fillText("FVF", (width / 6) * 5.5, height * 0.5);
  ctx.fillStyle = "#F97316";
  ctx.font = "700 7px sans-serif";
  ctx.fillText("TIERRA DEL FUEGO", (width / 6) * 2.5, height * 0.57);
  ctx.fillText("TIERRA DEL FUEGO", (width / 6) * 5.5, height * 0.57);
  ctx.restore();

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = 4;

  // --- Mapa de relieve liviano (micro-hoyuelos de pelota pro + costuras) ---
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = 256;
  bumpCanvas.height = 128;
  const bCtx = bumpCanvas.getContext("2d")!;
  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, 256, 128);

  // Micro-hoyuelos
  bCtx.fillStyle = "#6c6c6c";
  for (let y = 4; y < 128; y += 6) {
    for (let x = 4; x < 256; x += 6) {
      bCtx.beginPath();
      bCtx.arc(x + ((y / 6) % 2) * 3, y, 1.2, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Costuras en bajorrelieve
  bCtx.strokeStyle = "#222222";
  bCtx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const xStart = (256 / 6) * i;
    bCtx.beginPath();
    for (let y = 0; y <= 128; y += 8) {
      const onda = Math.sin((y / 128) * Math.PI * 2) * 14.5;
      const x = xStart + onda;
      if (y === 0) bCtx.moveTo(x, y);
      else bCtx.lineTo(x, y);
    }
    bCtx.stroke();
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;

  return { colorMap, bumpMap };
}

function PelotaMesh() {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);

  const { colorMap, bumpMap } = useMemo(() => crearTexturasPelotaVoley(), []);

  useFrame((state, delta) => {
    if (groupRef.current) {
      // Giro continuo elegante + reacción suave al cursor
      groupRef.current.rotation.y += delta * 0.42;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        state.pointer.y * 0.35 + 0.18,
        0.05
      );
      groupRef.current.rotation.z = THREE.MathUtils.lerp(
        groupRef.current.rotation.z,
        -state.pointer.x * 0.25,
        0.05
      );
    }
    if (ringRef.current) {
      ringRef.current.rotation.z += delta * 0.22;
      ringRef.current.rotation.x = Math.PI / 2.6;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= delta * 0.16;
      ring2Ref.current.rotation.y += delta * 0.12;
    }
  });

  return (
    <Float speed={2.1} rotationIntensity={0.35} floatIntensity={0.65}>
      <group ref={groupRef}>
        {/* Pelota oficial 3D */}
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[1.48, 48, 48]} />
          <meshStandardMaterial
            map={colorMap}
            bumpMap={bumpMap}
            bumpScale={0.035}
            roughness={0.32}
            metalness={0.08}
          />
        </mesh>

        {/* Anillo orbital naranja FVF */}
        <mesh ref={ringRef} rotation={[Math.PI / 2.6, 0.25, 0]}>
          <torusGeometry args={[2.08, 0.022, 16, 120]} />
          <meshStandardMaterial
            color="#F97316"
            emissive="#F97316"
            emissiveIntensity={1.1}
            roughness={0.2}
            transparent
            opacity={0.78}
          />
        </mesh>

        {/* Segundo anillo sutil azul celeste */}
        <mesh ref={ring2Ref} rotation={[-Math.PI / 3, -0.4, 0.3]}>
          <torusGeometry args={[2.32, 0.014, 16, 120]} />
          <meshStandardMaterial
            color="#93C5FD"
            emissive="#38BDF8"
            emissiveIntensity={0.6}
            transparent
            opacity={0.35}
          />
        </mesh>
      </group>
    </Float>
  );
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function FallbackEmblemaFvf() {
  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="relative w-52 h-52 rounded-full bg-gradient-to-br from-[#F97316]/30 via-[#1A2A44] to-slate-900 border-2 border-[#F97316]/50 shadow-2xl flex items-center justify-center animate-pulse">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-fvf.png"
          alt="Federación de Voleibol Fueguina"
          className="w-32 h-32 object-contain drop-shadow-2xl"
        />
      </div>
    </div>
  );
}

function ParticulasOrbitales({
  cantidad,
  radio,
  tamano,
  velocidad,
  color,
  opacidad,
}: {
  cantidad: number;
  radio: number;
  tamano: number;
  velocidad: number;
  color: string;
  opacidad: number;
}) {
  const pointsRef = useRef<THREE.Points>(null);

  const geometry = useMemo(() => {
    const arr = new Float32Array(cantidad * 3);
    for (let i = 0; i < cantidad; i++) {
      const t = (i + 0.5) / cantidad;
      const phi = Math.acos(1 - 2 * t);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = radio * (0.65 + 0.35 * (((i * 7) % 11) / 10));
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      arr[i * 3 + 2] = r * Math.cos(phi);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return geo;
  }, [cantidad, radio]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((_, delta) => {
    if (!pointsRef.current) return;
    pointsRef.current.rotation.y += delta * velocidad * 0.28;
    pointsRef.current.rotation.x += delta * velocidad * 0.1;
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        color={color}
        size={tamano}
        sizeAttenuation
        transparent
        opacity={opacidad}
        depthWrite={false}
      />
    </points>
  );
}

function suscribirMediaQuery(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function obtenerSnapshotDesktopPuntero() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export default function PelotaVoley3DScene() {
  const esDesktopPuntero = useSyncExternalStore(
    suscribirMediaQuery,
    obtenerSnapshotDesktopPuntero,
    () => false
  );

  return (
    <WebGLErrorBoundary fallback={<FallbackEmblemaFvf />}>
      <div
        className={`w-full h-full relative ${
          esDesktopPuntero
            ? "cursor-grab active:cursor-grabbing"
            : "pointer-events-none touch-pan-y"
        }`}
      >
        <Canvas
          camera={{ position: [0, 0.2, 5.1], fov: 42 }}
          dpr={[1, 1.5]}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        >
          {/* Iluminación cinematográfica de estadio */}
          <ambientLight intensity={0.75} />
          <directionalLight position={[5, 6, 5]} intensity={1.75} color="#FFF7ED" />
          <pointLight position={[-4, -3, 3]} intensity={1.2} color="#F97316" />
          <pointLight position={[3, 4, -4]} intensity={1.1} color="#60A5FA" />

          <PelotaMesh />

          <ParticulasOrbitales
            cantidad={esDesktopPuntero ? 45 : 24}
            radio={2.7}
            tamano={0.075}
            velocidad={0.45}
            color="#F97316"
            opacidad={0.7}
          />
          <ParticulasOrbitales
            cantidad={esDesktopPuntero ? 28 : 14}
            radio={3.0}
            tamano={0.055}
            velocidad={0.3}
            color="#E2E8F0"
            opacidad={0.45}
          />

          <ContactShadows
            position={[0, -2.05, 0]}
            opacity={0.4}
            scale={6}
            blur={2.2}
            far={4}
            resolution={256}
            frames={1}
            color="#020617"
          />

          {esDesktopPuntero && (
            <OrbitControls
              enableZoom={false}
              enablePan={false}
              rotateSpeed={0.65}
              autoRotate={false}
            />
          )}
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}

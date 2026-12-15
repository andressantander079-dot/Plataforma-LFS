"use client";

import { useRef, useState, type ReactNode, type MouseEvent } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";

interface Tarjeta3DTiltProps {
  children: ReactNode;
  className?: string;
  /** Intensidad máxima de inclinación en grados (default 9) */
  intensidad?: number;
  /** Mostrar reflejo de brillo especular siguiendo el cursor */
  brillo?: boolean;
}

/**
 * CONTENEDOR 3D TILT INTERACTIVO — FVF
 * Inclina suavemente cualquier tarjeta en perspectiva 3D según la posición del cursor
 * y proyecta un destello especular sutil. Respeta dispositivos táctiles sin lag.
 */
export function Tarjeta3DTilt({
  children,
  className = "",
  intensidad = 9,
  brillo = true,
}: Tarjeta3DTiltProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [brilloPos, setBrilloPos] = useState({ x: 50, y: 50, visible: false });

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springCfg = { stiffness: 260, damping: 24, mass: 0.6 };
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [intensidad, -intensidad]), springCfg);
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-intensidad, intensidad]), springCfg);

  const onMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!ref.current) return;
    if (
      typeof window !== "undefined" &&
      !window.matchMedia("(hover: hover) and (pointer: fine)").matches
    ) {
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    mouseX.set(px - 0.5);
    mouseY.set(py - 0.5);
    if (brillo) {
      setBrilloPos({ x: px * 100, y: py * 100, visible: true });
    }
  };

  const onMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
    if (brillo) setBrilloPos((p) => ({ ...p, visible: false }));
  };

  return (
    <div style={{ perspective: 1100 }} className="w-full h-full">
      <motion.div
        ref={ref}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: "preserve-3d",
        }}
        className={`relative will-change-transform ${className}`}
      >
        {children}
        {brillo && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 z-20"
            style={{
              opacity: brilloPos.visible ? 1 : 0,
              background: `radial-gradient(circle 240px at ${brilloPos.x}% ${brilloPos.y}%, rgba(255,255,255,0.16), transparent 72%)`,
            }}
          />
        )}
      </motion.div>
    </div>
  );
}

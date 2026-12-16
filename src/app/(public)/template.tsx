"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { motion } from "motion/react";

const suscribirNop = () => () => {};

function leerDireccionNavegacion(): number {
  try {
    const saved = Number(sessionStorage.getItem("fvf_nav_dir") ?? "1");
    return saved === -1 || saved === 1 ? saved : 1;
  } catch {
    return 1;
  }
}

/**
 * TEMPLATE DE DESLIZAMIENTO FLUIDO ENTRE PESTAÑAS PÚBLICAS — FVF
 * Next.js remonta `template.tsx` en cada navegación de ruta, logrando una
 * transición horizontal direccional (izquierda/derecha según el orden de la pestaña)
 * sin remontar la barra superior (`layout.tsx`).
 */
export default function PublicSlideTemplate({ children }: { children: ReactNode }) {
  const dir = useSyncExternalStore(suscribirNop, leerDireccionNavegacion, () => 1);

  return (
    <motion.div
      initial={{ opacity: 0, x: dir * 42 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{
        duration: 0.34,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="flex-1 flex flex-col will-change-transform"
    >
      {children}
    </motion.div>
  );
}

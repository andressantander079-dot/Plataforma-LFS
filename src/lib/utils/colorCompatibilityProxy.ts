"use client";

/**
 * Proxy temporal de compatibilidad sobre `window.getComputedStyle` para
 * convertir funciones cromáticas modernas de Tailwind v4 (`oklch`, `oklab`, `lab`, `lch`)
 * a `rgba(...)` usando un Canvas Singleton y caché en memoria.
 * Imprescindible al exportar PDFs o capturar placas en navegadores/renderizadores legacy.
 */
export function setupColorCompatibilityProxy(): () => void {
  if (typeof window === "undefined") return () => {};

  const originalGetComputedStyle = window.getComputedStyle;
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d");
  const colorCache = new Map<string, string>();

  const convertModernColorsInString = (value: string): string => {
    if (!value || typeof value !== "string") return value;
    if (
      !value.includes("oklch") &&
      !value.includes("oklab") &&
      !value.includes("lab(") &&
      !value.includes("lch(")
    ) {
      return value;
    }

    const colorRegex = /(oklch|oklab|lab|lch)\s*\([^)]+\)/gi;
    return value.replace(colorRegex, (match) => {
      const cached = colorCache.get(match);
      if (cached) return cached;

      try {
        if (ctx) {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = match;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
          const converted = `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
          colorCache.set(match, converted);
          return converted;
        }
      } catch {
        // Mantener valor original si falla la conversión
      }
      return match;
    });
  };

  window.getComputedStyle = function (elt: Element, pseudoElt?: string | null) {
    const style = originalGetComputedStyle(elt, pseudoElt);
    return new Proxy(style, {
      get(target, prop) {
        if (prop === "getPropertyValue") {
          return function (propertyName: string) {
            return convertModernColorsInString(target.getPropertyValue(propertyName));
          };
        }
        const value = Reflect.get(target, prop, target);
        if (typeof value === "function") {
          return value.bind(target);
        }
        if (typeof value === "string") {
          return convertModernColorsInString(value);
        }
        return value;
      },
    });
  };

  return () => {
    window.getComputedStyle = originalGetComputedStyle;
  };
}

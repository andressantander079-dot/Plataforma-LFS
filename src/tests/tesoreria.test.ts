import { describe, expect, it } from "vitest";
import {
  estadoCargo,
  estaVencido,
  formatearInputPesosAr,
  formatoPesos,
  montoEnLecturaRapida,
  parsearPesosAr,
  redondear,
  totalConRecargo,
} from "../lib/core/tesoreria/money";

const HOY = new Date("2026-08-18T12:00:00");

describe("Tesorería — recargo por mora", () => {
  it("sin vencimiento no hay recargo", () => {
    expect(totalConRecargo(10000, null, 10, HOY)).toBe(10000);
  });

  it("antes del vencimiento no hay recargo", () => {
    expect(totalConRecargo(10000, "2026-08-31", 10, HOY)).toBe(10000);
  });

  it("el día del vencimiento todavía no hay recargo", () => {
    expect(totalConRecargo(10000, "2026-08-18", 10, HOY)).toBe(10000);
  });

  it("vencido aplica el porcentaje sobre el monto", () => {
    expect(totalConRecargo(10000, "2026-08-10", 10, HOY)).toBe(11000);
    expect(totalConRecargo(45000, "2026-01-01", 15, HOY)).toBe(51750);
  });

  it("sin porcentaje configurado no hay recargo aunque esté vencido", () => {
    expect(totalConRecargo(10000, "2026-08-10", 0, HOY)).toBe(10000);
  });
});

describe("Tesorería — estado de cargo", () => {
  it("pendiente: no venció y no tiene pagos", () => {
    const e = estadoCargo(10000, "2026-08-31", 10, 0, false, HOY);
    expect(e.estado).toBe("pendiente");
    expect(e.saldo).toBe(10000);
  });

  it("parcial: pagó una parte", () => {
    const e = estadoCargo(10000, "2026-08-31", 10, 4000, false, HOY);
    expect(e.estado).toBe("parcial");
    expect(e.pagado).toBe(4000);
    expect(e.saldo).toBe(6000);
  });

  it("pagado: cubrió el total", () => {
    expect(estadoCargo(10000, "2026-08-31", 10, 10000, false, HOY).estado).toBe("pagado");
  });

  it("vencido: pasó la fecha y todavía debe", () => {
    const e = estadoCargo(10000, "2026-08-10", 10, 0, false, HOY);
    expect(e.estado).toBe("vencido");
    expect(e.total).toBe(11000);
    expect(e.recargo).toBe(1000);
    expect(e.saldo).toBe(11000);
  });

  it("vencido con pago parcial: el saldo incluye el recargo", () => {
    const e = estadoCargo(10000, "2026-08-10", 10, 5000, false, HOY);
    expect(e.estado).toBe("vencido");
    expect(e.saldo).toBe(6000);
  });

  it("vencido pagado completo CON recargo queda saldado", () => {
    expect(estadoCargo(10000, "2026-08-10", 10, 11000, false, HOY).estado).toBe("pagado");
  });

  it("vencido que pagó solo el monto original todavía debe el recargo", () => {
    const e = estadoCargo(10000, "2026-08-10", 10, 10000, false, HOY);
    expect(e.estado).toBe("vencido");
    expect(e.saldo).toBe(1000);
  });

  it("anulado: no debe nada y manda sobre todo", () => {
    const e = estadoCargo(10000, "2026-08-10", 10, 0, true, HOY);
    expect(e.estado).toBe("anulado");
    expect(e.saldo).toBe(0);
  });
});

describe("Tesorería — moneda argentina (ARS) sin errores de miles", () => {
  it("parsea correctamente 1.500.000 / 150.000 / 15.000 / 1.500 y centavos", () => {
    expect(parsearPesosAr("1.500.000")).toBe(1500000);
    expect(parsearPesosAr("$ 1.500.000")).toBe(1500000);
    expect(parsearPesosAr("150.000")).toBe(150000);
    expect(parsearPesosAr("$150.000")).toBe(150000);
    expect(parsearPesosAr("15.000")).toBe(15000);
    expect(parsearPesosAr("1.500")).toBe(1500);
    expect(parsearPesosAr("1.500,50")).toBe(1500.5);
    expect(parsearPesosAr("150000")).toBe(150000);
    expect(parsearPesosAr("1500.5")).toBe(1500.5);
    expect(parsearPesosAr("")).toBe(0);
  });

  it("formatea pesos argentinos sin ,00 innecesarios y con coma cuando hay centavos", () => {
    expect(formatoPesos(1500000)).toContain("1.500.000");
    expect(formatoPesos(1500000)).not.toContain(",00");
    expect(formatoPesos(150000)).toContain("150.000");
    expect(formatoPesos(15000)).toContain("15.000");
    expect(formatoPesos(1500)).toContain("1.500");
    expect(formatoPesos(45000)).toContain("45.000");
    expect(formatoPesos(1000.5)).toContain("1.000,50");
  });

  it("formatea en vivo al escribir en el input argentino", () => {
    expect(formatearInputPesosAr("1500000")).toEqual({ display: "1.500.000", numero: 1500000 });
    expect(formatearInputPesosAr("150000")).toEqual({ display: "150.000", numero: 150000 });
    expect(formatearInputPesosAr("15000")).toEqual({ display: "15.000", numero: 15000 });
    expect(formatearInputPesosAr("1500")).toEqual({ display: "1.500", numero: 1500 });
    expect(formatearInputPesosAr("1500,50")).toEqual({ display: "1.500,50", numero: 1500.5 });
  });

  it("genera lectura rápida anti-errores de ceros", () => {
    expect(montoEnLecturaRapida(1500000)).toBe("1 millón 500 mil pesos");
    expect(montoEnLecturaRapida(150000)).toBe("150 mil pesos");
    expect(montoEnLecturaRapida(15000)).toBe("15 mil pesos");
    expect(montoEnLecturaRapida(1500)).toBe("1 mil 500 pesos");
    expect(montoEnLecturaRapida(1500.5)).toBe("1 mil 500 pesos con 50 ctvs.");
  });
});

describe("Tesorería — utilidades", () => {
  it("redondea a 2 decimales", () => {
    expect(redondear(10000 * 1.1)).toBe(11000);
    expect(redondear(0.1 + 0.2)).toBe(0.3);
  });

  it("estaVencido respeta el día completo del vencimiento", () => {
    expect(estaVencido("2026-08-18", HOY)).toBe(false);
    expect(estaVencido("2026-08-17", HOY)).toBe(true);
    expect(estaVencido(null, HOY)).toBe(false);
  });
});

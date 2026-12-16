import { describe, expect, it } from "vitest";
import {
  puedeCerrarSetVoley,
  esCambioDeLadoTieBreak,
  partidoTieneGanador,
  evaluarCierreSetVoley,
  evaluarEstadoConvocatoriasVoley,
  calcularDuracionMinutos,
  rotarZonaHorario,
  desrotarZonaAntihorario,
  validarPosicionLibero,
  obtenerSacadorEnCancha,
  rotarFormacionConReglaLibero,
  validarSustitucionVoley,
  calcularEstadisticasPartidoVoley,
  filtrarEstadisticasPorPermiso,
  generarSetsWalkoverVoley,
  validarNombrePlanillero,
  type JugadorCanchaVoley,
  type EventoPuntoVoley,
  type PerfilJugadorEstadistica,
} from "../lib/core/rules/voleyRules";
import {
  AbsoluteTieException,
  calcularCocienteFederativo,
  puntosFederativosPartido,
  calculateStandings,
  type EquipoBaseVoley,
  type PartidoVoleyParaTabla,
} from "../lib/core/competencias/tabla";

describe("Voleibol FVF — Sets y Tanteador (Bo3 / Bo5)", () => {
  it("valida cierre de sets regulares a 25 puntos con diferencia de 2", () => {
    expect(puedeCerrarSetVoley(25, 20, 0, 5)).toBe(true);
    expect(puedeCerrarSetVoley(25, 24, 0, 5)).toBe(false);
    expect(puedeCerrarSetVoley(26, 24, 0, 5)).toBe(true);
    expect(puedeCerrarSetVoley(24, 22, 1, 3)).toBe(false);
  });

  it("valida cierre de Tie-Break a 15 puntos con diferencia de 2 (Set 5 en Bo5 y Set 3 en Bo3)", () => {
    expect(puedeCerrarSetVoley(15, 13, 4, 5)).toBe(true);
    expect(puedeCerrarSetVoley(15, 14, 4, 5)).toBe(false);
    expect(puedeCerrarSetVoley(17, 15, 2, 3)).toBe(true);
  });

  it("detecta cambio de lado en Tie-Break al llegar a 8 puntos", () => {
    expect(esCambioDeLadoTieBreak(8, 5, 4, 5)).toBe(true);
    expect(esCambioDeLadoTieBreak(8, 8, 4, 5)).toBe(false);
    expect(esCambioDeLadoTieBreak(8, 5, 0, 5)).toBe(false);
    expect(esCambioDeLadoTieBreak(5, 8, 2, 3)).toBe(true);
  });

  it("determina ganador del partido según formato Bo3 o Bo5", () => {
    expect(
      partidoTieneGanador(
        [
          { numero: 1, home: 25, away: 20, finalizado: true },
          { numero: 2, home: 25, away: 18, finalizado: true },
        ],
        3
      )
    ).toBe("home");
    expect(
      partidoTieneGanador(
        [
          { numero: 1, home: 25, away: 20, finalizado: true },
          { numero: 2, home: 25, away: 18, finalizado: true },
        ],
        5
      )
    ).toBeNull();
  });
});

describe("Voleibol FVF — Rotación FIVB y Salida Automática del Líbero en Z4", () => {
  it("rota horario Z1→Z6→Z5→Z4→Z3→Z2→Z1 y desrota en inverso", () => {
    expect(rotarZonaHorario(1)).toBe(6);
    expect(rotarZonaHorario(6)).toBe(5);
    expect(rotarZonaHorario(5)).toBe(4);
    expect(rotarZonaHorario(4)).toBe(3);
    expect(rotarZonaHorario(3)).toBe(2);
    expect(rotarZonaHorario(2)).toBe(1);
    expect(desrotarZonaAntihorario(6)).toBe(1);
    expect(desrotarZonaAntihorario(4)).toBe(5);
  });

  it("prohíbe posicionar un Líbero en la red (Z4, Z3, Z2)", () => {
    expect(validarPosicionLibero(true, 4).ok).toBe(false);
    expect(validarPosicionLibero(true, 3).ok).toBe(false);
    expect(validarPosicionLibero(true, 2).ok).toBe(false);
    expect(validarPosicionLibero(true, 1).ok).toBe(true);
    expect(validarPosicionLibero(true, 5).ok).toBe(true);
    expect(validarPosicionLibero(true, 6).ok).toBe(true);
  });

  it("al rotar Z5 → Z4 saca automáticamente al Líbero y reingresa al jugador reemplazado", () => {
    const libero: JugadorCanchaVoley = { id: "lib-1", nombre: "Sofía Líbero", numero: 12, esLibero: true, zona: 5 };
    const centralOriginal: JugadorCanchaVoley = { id: "cen-1", nombre: "Martina Central", numero: 7 };

    const enCancha: (JugadorCanchaVoley | null)[] = [
      { id: "p1", nombre: "Ana", numero: 1, zona: 1 },
      { id: "p6", nombre: "Belén", numero: 6, zona: 6 },
      libero, // en Z5 -> al rotar pasaría a Z4 (RED!)
      { id: "p4", nombre: "Camila", numero: 4, zona: 4 },
      { id: "p3", nombre: "Delfina", numero: 3, zona: 3 },
      { id: "p2", nombre: "Elena", numero: 2, zona: 2 },
    ];

    const res = rotarFormacionConReglaLibero(enCancha, [centralOriginal], { "lib-1": "cen-1" });

    // El jugador original ocupó Z4 y el líbero volvió al banco
    const jugadorEnZ4 = res.enCancha.find((p) => p?.zona === 4);
    expect(jugadorEnZ4?.id).toBe("cen-1");
    expect(res.enCancha.some((p) => p?.esLibero)).toBe(false);
    expect(res.banco.some((b) => b.id === "lib-1")).toBe(true);
    expect(res.reemplazosLibero["lib-1"]).toBeUndefined();
    expect(res.salidaAutomaticaLibero?.jugadorReingresa?.id).toBe("cen-1");

    // El sacador en Z1 ahora es Elena (venía de Z2)
    expect(obtenerSacadorEnCancha(res.enCancha)?.id).toBe("p2");
  });

  it("valida 6 sustituciones regulares y bloquea emparejamiento cruzado, permitiendo líbero ilimitado", () => {
    const out: JugadorCanchaVoley = { id: "a", nombre: "A", numero: 1, zona: 6 };
    const inP: JugadorCanchaVoley = { id: "b", nombre: "B", numero: 2 };
    const libero: JugadorCanchaVoley = { id: "lib", nombre: "L", numero: 9, esLibero: true };

    expect(
      validarSustitucionVoley({
        team: "home",
        playerOut: out,
        playerIn: inP,
        esAccionLibero: false,
        cambiosRealizadosEquipo: 6,
        historialSet: [],
      }).permitido
    ).toBe(false);

    expect(
      validarSustitucionVoley({
        team: "home",
        playerOut: out,
        playerIn: libero,
        esAccionLibero: true,
        cambiosRealizadosEquipo: 6,
        historialSet: [],
      }).permitido
    ).toBe(true);

    // Bloqueo de líbero intentando entrar en zona de red (Z3)
    expect(
      validarSustitucionVoley({
        team: "home",
        playerOut: { ...out, zona: 3 },
        playerIn: libero,
        esAccionLibero: true,
        cambiosRealizadosEquipo: 0,
        historialSet: [],
      }).permitido
    ).toBe(false);
  });
});

describe("Tabla Federativa FVF — compareFederativeStandings y AbsoluteTieException", () => {
  it("asigna puntos federativos 3-2-1-0 correctamente en Bo5 y Bo3", () => {
    expect(puntosFederativosPartido(3, 0, 5)).toEqual({ puntosFavor: 3, puntosContra: 0 });
    expect(puntosFederativosPartido(3, 1, 5)).toEqual({ puntosFavor: 3, puntosContra: 0 });
    expect(puntosFederativosPartido(3, 2, 5)).toEqual({ puntosFavor: 2, puntosContra: 1 });
    expect(puntosFederativosPartido(2, 0, 3)).toEqual({ puntosFavor: 3, puntosContra: 0 });
    expect(puntosFederativosPartido(2, 1, 3)).toEqual({ puntosFavor: 2, puntosContra: 1 });
  });

  it("aplica regla 999999 + SF cuando el denominador es 0", () => {
    expect(calcularCocienteFederativo(6, 0)).toBe(1000005);
    expect(calcularCocienteFederativo(3, 0)).toBe(1000002);
    expect(calcularCocienteFederativo(6, 0)).toBeGreaterThan(calcularCocienteFederativo(3, 0));
    expect(calcularCocienteFederativo(0, 0)).toBe(0);
  });

  it("desempata por PTS → PG → Cociente Sets → Cociente Tantos → Head-to-Head → Dif Puntos", () => {
    const equipos: EquipoBaseVoley[] = [
      { teamId: "A", nombre: "Club Alpha" },
      { teamId: "B", nombre: "Club Beta" },
      { teamId: "C", nombre: "Club Gamma" },
    ];
    // A y B empatan en 3 pts y 1 PG, pero A ganó 3-0 (SC=0 -> 999999+3) y B ganó 3-1 (SC=1 -> 3)
    const partidos: PartidoVoleyParaTabla[] = [
      { homeTeamId: "A", awayTeamId: "C", homeSets: 3, awaySets: 0, homePoints: 75, awayPoints: 50, formatoSets: 5 },
      { homeTeamId: "B", awayTeamId: "C", homeSets: 3, awaySets: 1, homePoints: 95, awayPoints: 75, formatoSets: 5 },
    ];

    const tabla = calculateStandings(equipos, partidos);
    expect(tabla.map((f) => f.teamId)).toEqual(["A", "B", "C"]);
  });

  it("resuelve empate por Duelo Directo (ida y vuelta) cuando cocientes generales coinciden", () => {
    // Si solo juegan entre ellos, el cociente general ya los separa; usamos 4 equipos para igualar generales y definir en H2H.
    const eq4: EquipoBaseVoley[] = [
      { teamId: "A", nombre: "A - Club Uno" },
      { teamId: "B", nombre: "B - Club Dos" },
      { teamId: "C", nombre: "C - Club Tres" },
      { teamId: "D", nombre: "D - Club Cuatro" },
    ];
    // B vence a A 3-0 (75-60), A vence a C 3-0 (75-60), D vence a B 3-0 (75-60)
    // A y B quedan con: 3 pts, 1 PG, 3 SF / 3 SC (cociente 1), 135 PF / 135 PC (cociente 1).
    // En Duelo Directo: B venció a A -> B debe quedar arriba de A!
    const partidos: PartidoVoleyParaTabla[] = [
      { homeTeamId: "B", awayTeamId: "A", homeSets: 3, awaySets: 0, homePoints: 75, awayPoints: 60, formatoSets: 5 },
      { homeTeamId: "A", awayTeamId: "C", homeSets: 3, awaySets: 0, homePoints: 75, awayPoints: 60, formatoSets: 5 },
      { homeTeamId: "D", awayTeamId: "B", homeSets: 3, awaySets: 0, homePoints: 75, awayPoints: 60, formatoSets: 5 },
    ];

    const tabla = calculateStandings(eq4, partidos);
    const idxA = tabla.findIndex((f) => f.teamId === "A");
    const idxB = tabla.findIndex((f) => f.teamId === "B");
    expect(idxB).toBeLessThan(idxA);
  });

  it("usa orden alfabético en tabla visual y lanza AbsoluteTieException al generar Play-Offs", () => {
    const equipos: EquipoBaseVoley[] = [
      { teamId: "Z", nombre: "Zorro Vóley" },
      { teamId: "A", nombre: "Águilas Vóley" },
    ];
    const sinPartidos: PartidoVoleyParaTabla[] = [];

    // En tabla visual: orden alfabético determinista
    const tablaVisual = calculateStandings(equipos, sinPartidos, { paraPlayoffs: false });
    expect(tablaVisual.map((f) => f.teamId)).toEqual(["A", "Z"]);

    // Al generar Play-Offs: detiene lanzando AbsoluteTieException
    expect(() => calculateStandings(equipos, sinPartidos, { paraPlayoffs: true })).toThrow(
      AbsoluteTieException
    );
  });
});

describe("Estadísticas Individuales FVF — 5 Tipos de Punto y Privacidad de Errores", () => {
  const jugadores: PerfilJugadorEstadistica[] = [
    { playerId: "jL1", nombre: "Lucía Local", numero: 10, fotoUrl: "/l1.jpg", teamId: "team-L", clubId: "club-L", equipoNombre: "Local" },
    { playerId: "jL2", nombre: "Sofía Local", numero: 4, fotoUrl: "/l2.jpg", teamId: "team-L", clubId: "club-L", equipoNombre: "Local" },
    { playerId: "jV1", nombre: "Carla Visita", numero: 7, fotoUrl: "/v1.jpg", teamId: "team-V", clubId: "club-V", equipoNombre: "Visita" },
  ];

  const eventos: EventoPuntoVoley[] = [
    { id: "e1", setNumber: 1, scoringTeamId: "team-L", origen: "saque_ace", scorerPlayerId: "jL1", scoreHome: 1, scoreAway: 0 },
    { id: "e2", setNumber: 1, scoringTeamId: "team-L", origen: "bloqueo", scorerPlayerId: "jL2", scoreHome: 2, scoreAway: 0 },
    { id: "e3", setNumber: 1, scoringTeamId: "team-L", origen: "remate", scorerPlayerId: "jL1", scoreHome: 3, scoreAway: 0 },
    // Error del rival (Carla Visita tiró la pelota afuera -> suma punto Local)
    { id: "e4", setNumber: 1, scoringTeamId: "team-L", origen: "error_rival", scorerPlayerId: null, errorPlayerId: "jV1", errorTeamId: "team-V", scoreHome: 4, scoreAway: 0 },
    // Error del local (Lucía Local tiró la pelota afuera -> suma punto Visita)
    { id: "e5", setNumber: 1, scoringTeamId: "team-V", origen: "error_rival", scorerPlayerId: null, errorPlayerId: "jL1", errorTeamId: "team-L", scoreHome: 4, scoreAway: 1 },
  ];

  it("calcula líderes por fundamento y aplica privacidad estricta de errores por club", () => {
    const brutas = calcularEstadisticasPartidoVoley(eventos, jugadores, "team-L", "team-V");

    expect(brutas.lideresPartido.maximoAnotador?.playerId).toBe("jL1");
    expect(brutas.lideresPartido.mejorBloqueador?.playerId).toBe("jL2");
    expect(brutas.lideresPartido.mejorSacador?.playerId).toBe("jL1");
    // En "Del partido" nunca se exponen errores individuales
    expect(brutas.lideresPartido.masErrores).toBeNull();

    // Vista para CLUB LOCAL: ve errores de Local (jL1 = 1), pero NUNCA de Visita (jV1 = null)
    const paraLocal = filtrarEstadisticasPorPermiso(
      brutas,
      { rol: "club", clubIdUsuario: "club-L" },
      "club-L",
      "club-V"
    );
    expect(paraLocal.jugadores.find((j) => j.playerId === "jL1")?.erroresPropios).toBe(1);
    expect(paraLocal.jugadores.find((j) => j.playerId === "jV1")?.erroresPropios).toBeNull();
    expect(paraLocal.lideresLocal.masErrores?.playerId).toBe("jL1");
    expect(paraLocal.lideresVisitante.masErrores).toBeNull();

    // Vista para CLUB VISITANTE: ve errores de Visita (jV1 = 1), pero NUNCA de Local (jL1 = null)
    const paraVisita = filtrarEstadisticasPorPermiso(
      brutas,
      { rol: "club", clubIdUsuario: "club-V" },
      "club-L",
      "club-V"
    );
    expect(paraVisita.jugadores.find((j) => j.playerId === "jV1")?.erroresPropios).toBe(1);
    expect(paraVisita.jugadores.find((j) => j.playerId === "jL1")?.erroresPropios).toBeNull();
    expect(paraVisita.lideresVisitante.masErrores?.playerId).toBe("jV1");
    expect(paraVisita.lideresLocal.masErrores).toBeNull();

    // Vista PÚBLICA: jamás ve errores individuales
    const paraPublico = filtrarEstadisticasPorPermiso(
      brutas,
      { rol: "publico" },
      "club-L",
      "club-V"
    );
    expect(paraPublico.jugadores.every((j) => j.erroresPropios === null)).toBe(true);
    expect(paraPublico.lideresLocal.masErrores).toBeNull();
    expect(paraPublico.lideresVisitante.masErrores).toBeNull();
  });
});

describe("Voleibol FVF — Cierre Anticipado Bo3 (2-0) / Bo5, Duración y Convocatorias", () => {
  it("en Bo3 al llegar 25-18 en Set 2 tras ganar Set 1 (2-0) cierra partido y etiqueta CERRAR SET 2 Y PLANILLA", () => {
    const res = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 1,
      setsGanadosVisitantePrevios: 0,
      bestOfSets: 3,
      setNumeroActual: 2,
      puntosLocalActual: 25,
      puntosVisitanteActual: 18,
    });

    expect(res.setListoParaCerrar).toBe(true);
    expect(res.ganadorSet).toBe("local");
    expect(res.cierraPartido).toBe(true);
    expect(res.ganadorPartido).toBe("local");
    expect(res.setsLocalProyectado).toBe(2);
    expect(res.setsVisitanteProyectado).toBe(0);
    expect(res.etiquetaBotonCierre).toBe("CERRAR SET 2 Y PLANILLA");
    expect(res.esTieBreak).toBe(false);
  });

  it("en Bo3 si Set 1 termina 25-20 (1-0) NO cierra partido y etiqueta CERRAR SET 1", () => {
    const res = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 0,
      setsGanadosVisitantePrevios: 0,
      bestOfSets: 3,
      setNumeroActual: 1,
      puntosLocalActual: 25,
      puntosVisitanteActual: 20,
    });

    expect(res.setListoParaCerrar).toBe(true);
    expect(res.ganadorSet).toBe("local");
    expect(res.cierraPartido).toBe(false);
    expect(res.ganadorPartido).toBeNull();
    expect(res.setsLocalProyectado).toBe(1);
    expect(res.setsVisitanteProyectado).toBe(0);
    expect(res.etiquetaBotonCierre).toBe("CERRAR SET 1");
  });

  it("en Bo3 si Visitante empata 1-1 en Set 2 NO cierra partido, pero en Set 3 (15-12) sí cierra 2-1", () => {
    const set2 = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 1,
      setsGanadosVisitantePrevios: 0,
      bestOfSets: 3,
      setNumeroActual: 2,
      puntosLocalActual: 21,
      puntosVisitanteActual: 25,
    });
    expect(set2.setListoParaCerrar).toBe(true);
    expect(set2.cierraPartido).toBe(false);
    expect(set2.setsLocalProyectado).toBe(1);
    expect(set2.setsVisitanteProyectado).toBe(1);
    expect(set2.etiquetaBotonCierre).toBe("CERRAR SET 2");

    const set3 = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 1,
      setsGanadosVisitantePrevios: 1,
      bestOfSets: 3,
      setNumeroActual: 3,
      puntosLocalActual: 12,
      puntosVisitanteActual: 15,
    });
    expect(set3.setListoParaCerrar).toBe(true);
    expect(set3.esTieBreak).toBe(true);
    expect(set3.cierraPartido).toBe(true);
    expect(set3.ganadorPartido).toBe("visitante");
    expect(set3.setsLocalProyectado).toBe(1);
    expect(set3.setsVisitanteProyectado).toBe(2);
    expect(set3.etiquetaBotonCierre).toBe("CERRAR SET 3 Y PLANILLA");
  });

  it("en Bo5 NO cierra en 2-0, y SÍ cierra en 3-0 (Set 3), 3-1 (Set 4) y 3-2 (Set 5 tie-break)", () => {
    const bo5Set2 = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 1,
      setsGanadosVisitantePrevios: 0,
      bestOfSets: 5,
      setNumeroActual: 2,
      puntosLocalActual: 25,
      puntosVisitanteActual: 19,
    });
    expect(bo5Set2.cierraPartido).toBe(false);
    expect(bo5Set2.etiquetaBotonCierre).toBe("CERRAR SET 2");

    const bo5Set3 = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 2,
      setsGanadosVisitantePrevios: 0,
      bestOfSets: 5,
      setNumeroActual: 3,
      puntosLocalActual: 25,
      puntosVisitanteActual: 22,
    });
    expect(bo5Set3.cierraPartido).toBe(true);
    expect(bo5Set3.ganadorPartido).toBe("local");
    expect(bo5Set3.etiquetaBotonCierre).toBe("CERRAR SET 3 Y PLANILLA");

    const bo5Set5 = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 2,
      setsGanadosVisitantePrevios: 2,
      bestOfSets: 5,
      setNumeroActual: 5,
      puntosLocalActual: 16,
      puntosVisitanteActual: 14,
    });
    expect(bo5Set5.esTieBreak).toBe(true);
    expect(bo5Set5.cierraPartido).toBe(true);
    expect(bo5Set5.ganadorPartido).toBe("local");
    expect(bo5Set5.etiquetaBotonCierre).toBe("CERRAR SET 5 Y PLANILLA");
  });

  it("no marca cierre si aún no se alcanzó la diferencia de 2 puntos (ej. 25-24 en Set 2 Bo3)", () => {
    const res = evaluarCierreSetVoley({
      setsGanadosLocalPrevios: 1,
      setsGanadosVisitantePrevios: 0,
      bestOfSets: 3,
      setNumeroActual: 2,
      puntosLocalActual: 25,
      puntosVisitanteActual: 24,
    });
    expect(res.setListoParaCerrar).toBe(false);
    expect(res.cierraPartido).toBe(false);
    expect(res.ganadorSet).toBeNull();
    expect(res.ganadorPartido).toBeNull();
  });

  it("calcula duración de set/partido en minutos con mínimo de 1 min para intervalos válidos", () => {
    expect(
      calcularDuracionMinutos("2026-12-15T18:00:00.000Z", "2026-12-15T18:24:00.000Z")
    ).toBe(24);
    expect(
      calcularDuracionMinutos("2026-12-15T18:00:00.000Z", "2026-12-15T18:00:20.000Z")
    ).toBe(1);
    expect(
      calcularDuracionMinutos("2026-12-15T18:10:00.000Z", "2026-12-15T18:05:00.000Z")
    ).toBeNull();
    expect(calcularDuracionMinutos(null, "2026-12-15T18:24:00.000Z")).toBeNull();
  });

  it("marca convocatorias como verificadas si ambos confirmaron, si hay 6 titulares o si el partido está en vivo/finalizado", () => {
    const pendiente = evaluarEstadoConvocatoriasVoley({
      confirmadaLocal: "2026-12-15T17:00:00.000Z",
      confirmadaVisitante: null,
      titularesLocalCount: 6,
      titularesVisitanteCount: 3,
      partidoEnVivo: false,
      partidoFinalizado: false,
      nombreLocal: "Club Local",
      nombreVisitante: "Atlético Austral",
    });
    expect(pendiente.ambasConfirmadas).toBe(false);
    expect(pendiente.localConfirmada).toBe(true);
    expect(pendiente.visitanteConfirmada).toBe(false);
    expect(pendiente.detalle).toContain("Atlético Austral");

    // 6 titulares cargados en ambos equipos -> VERIFICADO aunque falte confirmación formal
    const porTitulares = evaluarEstadoConvocatoriasVoley({
      confirmadaLocal: "2026-12-15T17:00:00.000Z",
      confirmadaVisitante: null,
      titularesLocalCount: 6,
      titularesVisitanteCount: 6,
      partidoEnVivo: false,
      partidoFinalizado: false,
      nombreLocal: "Club Local",
      nombreVisitante: "Atlético Austral",
    });
    expect(porTitulares.ambasConfirmadas).toBe(true);
    expect(porTitulares.resueltoOperativamente).toBe(true);

    // Partido ya en vivo -> VERIFICADO
    const enVivo = evaluarEstadoConvocatoriasVoley({
      confirmadaLocal: null,
      confirmadaVisitante: null,
      titularesLocalCount: 0,
      titularesVisitanteCount: 0,
      partidoEnVivo: true,
      partidoFinalizado: false,
    });
    expect(enVivo.ambasConfirmadas).toBe(true);

    // Partido finalizado -> VERIFICADO
    const finalizado = evaluarEstadoConvocatoriasVoley({
      confirmadaLocal: null,
      confirmadaVisitante: null,
      titularesLocalCount: 0,
      titularesVisitanteCount: 0,
      partidoEnVivo: false,
      partidoFinalizado: true,
    });
    expect(finalizado.ambasConfirmadas).toBe(true);
  });

  it("generarSetsWalkoverVoley produce 2-0 (25-0) en Bo3 y 3-0 (25-0) en Bo5", () => {
    const woBo3 = generarSetsWalkoverVoley(3, "home", "2026-12-15T20:00:00.000Z");
    expect(woBo3).toHaveLength(2);
    expect(woBo3.every((s) => s.home === 25 && s.away === 0 && s.finalizado)).toBe(true);

    const woBo5 = generarSetsWalkoverVoley(5, "away", "2026-12-15T20:00:00.000Z");
    expect(woBo5).toHaveLength(3);
    expect(woBo5.every((s) => s.home === 0 && s.away === 25 && s.finalizado)).toBe(true);
  });

  it("validarNombrePlanillero acepta nombres con letras/acentos y rechaza números o vacíos", () => {
    expect(validarNombrePlanillero("María José O'Connor").ok).toBe(true);
    expect(validarNombrePlanillero("Andrés Pérez-López").ok).toBe(true);
    expect(validarNombrePlanillero("").ok).toBe(false);
    expect(validarNombrePlanillero("A").ok).toBe(false);
    expect(validarNombrePlanillero("Planillero 123").ok).toBe(false);
    expect(validarNombrePlanillero("planillero@fvf.ar").ok).toBe(false);
  });
});

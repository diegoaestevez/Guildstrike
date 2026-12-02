class ErrorReglaInscripcion extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.estado = estado;
  }
}

function normalizarJuego(juego) {
  return typeof juego === 'string' ? juego.trim().toLocaleLowerCase() : '';
}

function obtenerCuentasEquipo(equipo) {
  const correos = [
    equipo.capitan && equipo.capitan.correo,
    ...(equipo.integrantes || []).map((integrante) => integrante.correo)
  ];
  return correos
    .filter((correo) => typeof correo === 'string' && correo.trim())
    .map((correo) => correo.trim().toLocaleLowerCase());
}

function validarInscripcionEquipo(equipo, equiposInscritos, juegoTorneo) {
  if (!normalizarJuego(juegoTorneo)) {
    throw new ErrorReglaInscripcion('El torneo debe tener un juego configurado.', 400);
  }
  if (normalizarJuego(equipo.juego) !== normalizarJuego(juegoTorneo)) {
    throw new ErrorReglaInscripcion(
      `El juego del equipo ${equipo.nombre} debe coincidir con el juego del torneo (${juegoTorneo}).`,
      400
    );
  }

  const cuentasInscritas = new Map();
  equiposInscritos.forEach((equipoInscrito) => {
    obtenerCuentasEquipo(equipoInscrito).forEach((correo) => {
      cuentasInscritas.set(correo, equipoInscrito.nombre);
    });
  });

  const cuentaRepetida = obtenerCuentasEquipo(equipo).find((correo) => cuentasInscritas.has(correo));
  if (cuentaRepetida) {
    throw new ErrorReglaInscripcion(
      `La cuenta ${cuentaRepetida} ya está registrada con el equipo ${cuentasInscritas.get(cuentaRepetida)} en este torneo.`,
      409
    );
  }
}

module.exports = { validarInscripcionEquipo };

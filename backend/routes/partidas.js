const express = require('express');
const Arbitro = require('../models/Arbitro');
const Ronda = require('../models/Ronda');
const TorneoEliminacionSimple = require('../models/TorneoEliminacionSimple');
const Evidencia = require('../models/Evidencia');
const EventoPartida = require('../models/EventoPartida');
const EquipoPersistido = require('../persistence/Equipo');
const TorneoPersistido = require('../persistence/Torneo');
const ConfiguracionAdmin = require('../persistence/ConfiguracionAdmin');
const {
  FORMATOS_EVIDENCIA,
  TAMANO_MAXIMO_EVIDENCIA_BYTES,
  LIMITE_EVIDENCIA_MINUTOS
} = require('../config/limitesEvidencia');
const {
  ErrorSolicitud,
  obtenerUsuario,
  ejecutarReglasDominio,
  enviarError
} = require('../services/solicitudUsuario');
const { crearPartidaDominio, persistirPartidaDominio } = require('../services/partidaPersistencia');
const { crearEquipoDominio } = require('../services/dominioPersistencia');
const {
  notificarEventoPartida,
  notificacionDto
} = require('../services/notificacionesAdmin');

const router = express.Router();
let procesandoVencimientosEvidencia = false;
const populatePartidas = [
  { path: 'rondas.partidas.equipos', populate: { path: 'capitan', select: 'nombre correo rol' } },
  { path: 'rondas.partidas.marcadoresReportados.capitan', select: 'nombre correo rol' },
  { path: 'rondas.partidas.marcadoresReportados.equipo', select: 'nombre' },
  { path: 'rondas.partidas.evidencias.equipo', select: 'nombre' },
  { path: 'rondas.partidas.disputa.solicitante', select: 'nombre correo rol' },
  { path: 'rondas.partidas.disputa.arbitro', select: 'nombre correo rol' },
  { path: 'rondas.partidas.disputa.equipoGanador', select: 'nombre' },
  { path: 'rondas.partidas.ganador', select: 'nombre' },
  { path: 'rondas.partidas.eventos.usuario', select: 'nombre rol' }
];

function idDe(valor) {
  if (!valor) return null;
  return String(valor._id || valor);
}

function usuarioDto(usuario) {
  if (!usuario) return null;
  return {
    id: idDe(usuario),
    nombre: usuario.nombre || '',
    rol: usuario.rol || ''
  };
}

function partidaDto(torneo, ronda, partida, limiteEvidenciaMinutos = LIMITE_EVIDENCIA_MINUTOS) {
  return {
    id: partida.id,
    torneo: { id: idDe(torneo), nombre: torneo.nombre },
    ronda: ronda.numero,
    equipos: (partida.equipos || []).map((equipo, indice) => ({
      id: idDe(equipo),
      nombre: partida.nombresEquipos && partida.nombresEquipos[indice]
        || equipo.nombre
        || '',
      capitan: usuarioDto(equipo.capitan)
    })),
    fechaProgramada: partida.fechaProgramada,
    fechaFin: partida.fechaFin,
    limiteEvidenciaMinutos: partida.limiteEvidenciaMinutos || limiteEvidenciaMinutos,
    estado: partida.estado,
    marcadoresReportados: (partida.marcadoresReportados || []).map((reporte) => ({
      capitan: usuarioDto(reporte.capitan),
      equipo: {
        id: idDe(reporte.equipo),
        nombre: reporte.equipo && reporte.equipo.nombre ? reporte.equipo.nombre : ''
      },
      marcadorPropio: reporte.marcadorPropio,
      marcadorRival: reporte.marcadorRival,
      fecha: reporte.fecha
    })),
    evidencias: (partida.evidencias || []).map((registro) => ({
      equipo: {
        id: idDe(registro.equipo),
        nombre: registro.equipo && registro.equipo.nombre ? registro.equipo.nombre : ''
      },
      nombre: registro.evidencia.nombre,
      tipo: registro.evidencia.tipo,
      tamanoBytes: registro.evidencia.tamanoBytes,
      fechaCarga: registro.evidencia.fechaCarga
    })),
    disputa: partida.disputa
      ? {
        estado: partida.disputa.estado,
        motivo: partida.disputa.motivo,
        solicitante: usuarioDto(partida.disputa.solicitante),
        arbitro: usuarioDto(partida.disputa.arbitro),
        equipoGanador: partida.disputa.equipoGanador
          ? { id: idDe(partida.disputa.equipoGanador), nombre: partida.disputa.equipoGanador.nombre }
          : null,
        fechaCreacion: partida.disputa.fechaCreacion,
        fechaResolucion: partida.disputa.fechaResolucion,
        justificacion: partida.disputa.justificacion
      }
      : null,
    ganador: partida.ganador
      ? { id: idDe(partida.ganador), nombre: partida.ganador.nombre }
      : null,
    eventos: (partida.eventos || []).map((evento) => ({
      tipo: evento.tipo,
      usuario: evento.usuario
        ? {
          id: idDe(evento.usuario),
          nombre: evento.usuarioNombre || evento.usuario.nombre || '',
          rol: evento.usuarioRol || evento.usuario.rol || ''
        }
        : null,
      descripcion: evento.descripcion,
      fecha: evento.fecha
    }))
  };
}

async function cargarPartida(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 80) {
    throw new ErrorSolicitud('El identificador de la partida no es válido.', 400);
  }
  const torneo = await TorneoPersistido.findOne({ 'rondas.partidas.id': id }).populate(populatePartidas);
  if (!torneo) throw new ErrorSolicitud('No se encontró la partida.', 404);
  for (const ronda of torneo.rondas) {
    const partida = ronda.partidas.find((fixture) => fixture.id === id);
    if (partida) return { torneo, ronda, documento: partida };
  }
  throw new ErrorSolicitud('No se encontró la partida.', 404);
}

async function obtenerCapitanParticipante(usuario, documento, partida) {
  const equiposPartida = documento.equipos.map(idDe);
  const equipoDocumento = await EquipoPersistido.findOne({
    _id: { $in: equiposPartida },
    capitan: usuario._id
  });
  if (!equipoDocumento) {
    throw new ErrorSolicitud('Crea un equipo antes de operar una partida.', 403);
  }
  const equipoPartida = documento.equipos.find((equipo) => idDe(equipo) === idDe(equipoDocumento));
  if (!equipoPartida) {
    throw new ErrorSolicitud('Solo el capitán de un equipo participante puede realizar esta acción.', 403);
  }
  return partida.equipos.find((equipo) => equipo.id === idDe(equipoPartida)).capitan;
}

async function obtenerConfiguracionEvidencia() {
  const configuracion = await ConfiguracionAdmin.findOne({ clave: 'principal' });
  return {
    formatosEvidencia: configuracion ? configuracion.formatosEvidencia : FORMATOS_EVIDENCIA,
    tamanoMaximoEvidenciaBytes: configuracion
      ? configuracion.tamanoMaximoEvidenciaBytes
      : TAMANO_MAXIMO_EVIDENCIA_BYTES,
    limiteEvidenciaMinutos: configuracion
      ? configuracion.limiteEvidenciaMinutos
      : LIMITE_EVIDENCIA_MINUTOS
  };
}

async function modificarPartida(req, res, contexto, accion, notificar) {
  try {
    const { torneo, ronda, documento } = await cargarPartida(req.params.id);
    if (await resolverVencimientoEvidencia(torneo, ronda, documento)) {
      throw new ErrorSolicitud(
        'El plazo venció y la partida ya fue adjudicada al equipo que subió evidencia.',
        409
      );
    }
    const partida = ejecutarReglasDominio(() => crearPartidaDominio(documento));
    const resultado = await accion({ torneo, ronda, documento, partida });
    persistirPartidaDominio(documento, partida);
    await torneo.save();
    const siguienteRondaGenerada = await generarSiguienteRonda(torneo, ronda);
    await torneo.populate(populatePartidas);
    const partidaActualizada = torneo.rondas
      .find((item) => item.numero === ronda.numero)
      .partidas.find((item) => item.id === documento.id);
    const notificacion = notificar
      ? await notificar({ torneo, partida: partidaActualizada })
      : null;
    const notificacionCampeon = await notificarCampeonSiProcede(torneo);
    const { limiteEvidenciaMinutos } = await obtenerConfiguracionEvidencia();
    res.json({
      ok: true,
      ...(resultado || {}),
      siguienteRondaGenerada,
      ...(notificacion ? { notificacion: notificacionDto(notificacion) } : {}),
      ...(notificacionCampeon
        ? { notificacionCampeon: notificacionDto(notificacionCampeon) }
        : {}),
      partida: partidaDto(torneo, ronda, partidaActualizada, limiteEvidenciaMinutos)
    });
  } catch (error) {
    enviarError(res, error, contexto);
  }
}

function ambosEquiposSubieronEvidencia(partida) {
  const equiposConEvidencia = new Set(
    (partida.evidencias || []).map((registro) => idDe(registro.equipo))
  );
  return partida.equipos.every((equipo) => equiposConEvidencia.has(idDe(equipo)));
}

async function notificarGanadorSiProcede(torneo, partida) {
  const disputaResuelta = partida.disputa && partida.disputa.estado === 'RESUELTO';
  const victoriaPorEvidencia = (partida.eventos || []).some(
    (evento) => evento.tipo === 'VICTORIA_POR_EVIDENCIA'
  );
  if (!partida.ganador || partida.disputa && partida.disputa.estado === 'ABIERTO'
    || (!disputaResuelta && !victoriaPorEvidencia && !ambosEquiposSubieronEvidencia(partida))) {
    return null;
  }
  return notificarEventoPartida({
    torneo,
    partida,
    tipo: 'PARTIDA_GANADOR',
    contenido: `Ganó ${partida.ganador.nombre} y avanza a siguiente ronda.`
  });
}

function fechaLimiteEvidencia(partida, limiteEvidenciaMinutos) {
  if (!partida.fechaFin) return null;
  const limite = partida.limiteEvidenciaMinutos || limiteEvidenciaMinutos;
  return new Date(partida.fechaFin).getTime() + limite * 60 * 1000;
}

async function resolverVencimientoEvidencia(torneo, ronda, documento, ahora = Date.now()) {
  if (!documento.fechaFin || documento.ganador
    || !['EN_CURSO', 'FINALIZADA'].includes(documento.estado)
    || documento.disputa && documento.disputa.estado === 'ABIERTO') {
    return false;
  }
  const reglas = await obtenerConfiguracionEvidencia();
  if (ahora < fechaLimiteEvidencia(documento, reglas.limiteEvidenciaMinutos)) return false;
  const equiposConEvidencia = new Set(
    (documento.evidencias || []).map((registro) => idDe(registro.equipo))
  );
  if (equiposConEvidencia.size !== 1) return false;

  const partida = ejecutarReglasDominio(() => crearPartidaDominio(documento));
  const idGanador = equiposConEvidencia.values().next().value;
  const ganador = partida.equipos.find((equipo) => equipo.id === idGanador);
  ejecutarReglasDominio(() => partida.adjudicarVictoriaPorEvidencia(ganador));
  persistirPartidaDominio(documento, partida);
  await torneo.save();
  await generarSiguienteRonda(torneo, ronda);
  await torneo.populate(populatePartidas);
  const partidaActualizada = torneo.rondas
    .find((item) => item.numero === ronda.numero)
    .partidas.find((item) => item.id === documento.id);
  await notificarGanadorSiProcede(torneo, partidaActualizada);
  await notificarCampeonSiProcede(torneo);
  return true;
}

async function notificarCampeonSiProcede(torneo) {
  if (torneo.estado !== 'FINALIZADO') return null;
  const ultimaRonda = torneo.rondas[torneo.rondas.length - 1];
  const final = ultimaRonda && ultimaRonda.partidas.find((partida) => partida.ganador);
  if (!final) return null;
  return notificarEventoPartida({
    torneo,
    partida: final,
    tipo: 'TORNEO_CAMPEON',
    contenido: `Campeón del torneo ${torneo.nombre}: ${final.ganador.nombre}.`
  });
}

async function generarSiguienteRonda(torneo, ronda) {
  const ultimaRonda = torneo.rondas[torneo.rondas.length - 1];
  if (ultimaRonda !== ronda
    || !ronda.partidas.length
    || ronda.partidas.some((partida) => !['FINALIZADA', 'AUDITADA'].includes(partida.estado))) {
    return false;
  }

  const equiposSiguientes = ronda.partidas.map((partida) => partida.ganador).filter(Boolean);
  if (ronda.paseAutomatico) equiposSiguientes.push(ronda.paseAutomatico);
  if (equiposSiguientes.length !== ronda.partidas.length + (ronda.paseAutomatico ? 1 : 0)) {
    throw new ErrorSolicitud('No se puede avanzar la ronda: falta determinar el ganador de una partida.', 409);
  }
  if (equiposSiguientes.length === 1) {
    torneo.estado = 'FINALIZADO';
    torneo.campeon = idDe(equiposSiguientes[0]);
    torneo.campeonNombre = equiposSiguientes[0].nombre || null;
    torneo.finalizadoEn = new Date();
    torneo.equiposHistoricos = torneo.equipos.map(idDe);
    torneo.equipos = [];
    if (torneo.arbitroAsignado) {
      torneo.arbitroHistorico = idDe(torneo.arbitroAsignado);
      torneo.arbitroAsignado = null;
    }
    await torneo.save();
    return false;
  }
  if (equiposSiguientes.length === 0) return false;

  const idsEquipos = equiposSiguientes.map(idDe);
  const documentosEquipos = await EquipoPersistido.find({ _id: { $in: idsEquipos } })
    .populate('capitan');
  if (documentosEquipos.length !== idsEquipos.length) {
    throw new ErrorSolicitud('No se pudieron cargar todos los equipos clasificados.', 409);
  }

  const equiposPorId = new Map(documentosEquipos.map((equipo) => [String(equipo._id), equipo]));
  const equiposDominio = idsEquipos.map((id) => (
    ejecutarReglasDominio(() => crearEquipoDominio(equiposPorId.get(id)))
  ));
  const torneoDominio = new TorneoEliminacionSimple(String(torneo._id), torneo.nombre);
  torneoDominio.estado = torneo.estado;
  torneoDominio.equipos = equiposDominio;
  const rondaDominio = new Ronda(ronda.numero + 1);
  ejecutarReglasDominio(() => torneoDominio.armarEmparejamientos(rondaDominio, equiposDominio));

  torneo.rondas.push({
    numero: rondaDominio.numero,
    partidas: rondaDominio.partidas.map((partida) => ({
      id: `${torneo._id}-${partida.id}`, // id único por torneo
      equipos: partida.equipos.map((equipo) => equipo.id),
      nombresEquipos: partida.equipos.map((equipo) => equipo.nombre),
      fechaProgramada: partida.fechaProgramada,
      estado: partida.estado
    })),
    paseAutomatico: rondaDominio.paseAutomatico ? rondaDominio.paseAutomatico.id : null
  });
  await torneo.save();
  return true;
}

router.get('/', async (req, res) => {
  try {
    const torneos = await TorneoPersistido.find({ 'rondas.partidas.0': { $exists: true } })
      .populate(populatePartidas)
      .sort({ createdAt: -1 });
    let equipoIds = null;
    let arbitroId = null;
    if (req.query.usuarioId) {
      const usuario = await obtenerUsuario(req, null);
      if (usuario.rol === 'CAPITAN') {
        const equipos = await EquipoPersistido.find({ capitan: usuario._id }).select('_id');
        equipoIds = new Set(equipos.map((equipo) => String(equipo._id)));
      } else if (usuario.rol === 'ARBITRO') {
        arbitroId = idDe(usuario);
      }
    }

    const historial = req.query.historial === 'true';
    const { limiteEvidenciaMinutos } = await obtenerConfiguracionEvidencia();
    const partidas = [];
    torneos.forEach((torneo) => {
      torneo.rondas.forEach((ronda) => {
        ronda.partidas.forEach((partida) => {
          if (historial && !['FINALIZADA', 'AUDITADA'].includes(partida.estado)) return;
          if (equipoIds && !partida.equipos.some((equipo) => equipoIds.has(idDe(equipo)))) return;
          if (arbitroId
            && idDe(torneo.arbitroAsignado) !== arbitroId
            && idDe(torneo.arbitroHistorico) !== arbitroId) return;
          partidas.push(partidaDto(torneo, ronda, partida, limiteEvidenciaMinutos));
        });
      });
    });
    res.json({ ok: true, partidas });
  } catch (error) {
    enviarError(res, error, 'Error al consultar partidas');
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { torneo, ronda, documento } = await cargarPartida(req.params.id);
    const { limiteEvidenciaMinutos } = await obtenerConfiguracionEvidencia();
    res.json({
      ok: true,
      partida: partidaDto(torneo, ronda, documento, limiteEvidenciaMinutos)
    });
  } catch (error) {
    enviarError(res, error, 'Error al consultar partida');
  }
});

router.get('/:id/evidencias', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['ARBITRO']);
    const { torneo, documento } = await cargarPartida(req.params.id);
    if (idDe(torneo.arbitroAsignado) !== idDe(usuario)) {
      throw new ErrorSolicitud('Solo el árbitro asignado puede revisar estas evidencias.', 403);
    }
    if (!documento.disputa) {
      throw new ErrorSolicitud('Las evidencias detalladas solo están disponibles para partidas con disputa.', 409);
    }
    res.json({
      ok: true,
      evidencias: (documento.evidencias || []).map((registro) => ({
        equipo: {
          id: idDe(registro.equipo),
          nombre: registro.equipo.nombre || ''
        },
        nombre: registro.evidencia.nombre,
        tipo: registro.evidencia.tipo,
        tamanoBytes: registro.evidencia.tamanoBytes,
        fechaCarga: registro.evidencia.fechaCarga,
        contenido: registro.evidencia.contenido
      }))
    });
  } catch (error) {
    enviarError(res, error, 'Error al consultar evidencias');
  }
});

router.post('/:id/iniciar', async (req, res) => {
  await modificarPartida(req, res, 'Error al iniciar partida', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    await obtenerCapitanParticipante(usuario, documento, partida);
    ejecutarReglasDominio(() => partida.iniciar());
  }, ({ torneo, partida }) => notificarEventoPartida({
    torneo,
    partida,
    tipo: 'PARTIDA_INICIADA',
    contenido: `Comenzó partida de ${partida.equipos.map((equipo) => equipo.nombre).join(' vs ')}.`
  }));
});

router.post('/:id/finalizar', async (req, res) => {
  await modificarPartida(req, res, 'Error al finalizar partida', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    if (documento.estado !== 'EN_CURSO' || documento.fechaFin) {
      throw new ErrorSolicitud('Primero inicia la partida; después podrás finalizarla una sola vez.', 409);
    }
    const capitan = await obtenerCapitanParticipante(usuario, documento, partida);
    const reglas = await obtenerConfiguracionEvidencia();
    documento.limiteEvidenciaMinutos = reglas.limiteEvidenciaMinutos;
    ejecutarReglasDominio(() => partida.finalizarJuego());
    partida.eventos.push(new EventoPartida(
      'PARTIDA_FINALIZADA',
      capitan,
      'La partida finalizó'
    ));
  }, ({ torneo, partida }) => notificarEventoPartida({
    torneo,
    partida,
    tipo: 'PARTIDA_FINALIZADA',
    contenido: `Finalizó partida ${partida.equipos.map((equipo) => equipo.nombre).join(' vs ')}.`
  }));
});

router.post('/:id/evidencias', async (req, res) => {
  await modificarPartida(req, res, 'Error al registrar evidencia', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const capitanDocumento = await obtenerCapitanParticipante(usuario, documento, partida);
    const { nombre, tipo, tamanoBytes, contenido } = req.body || {};
    if (typeof contenido !== 'string' || !contenido || contenido.length > Math.ceil(TAMANO_MAXIMO_EVIDENCIA_BYTES * 4 / 3) + 4) {
      throw new ErrorSolicitud('Selecciona una evidencia válida de hasta 5 MB.', 400);
    }
    const datos = Buffer.from(contenido, 'base64');
    if (datos.toString('base64') !== contenido || datos.length !== tamanoBytes) {
      throw new ErrorSolicitud('El contenido de la evidencia está incompleto o no coincide con su tamaño.', 400);
    }
    const evidencia = ejecutarReglasDominio(() => new Evidencia({
      nombre,
      tipo,
      tamanoBytes: datos.length,
      fechaCarga: new Date(),
      contenido
    }));
    const reglas = await obtenerConfiguracionEvidencia();
    const fechaLimite = fechaLimiteEvidencia(documento, reglas.limiteEvidenciaMinutos);
    const equiposConEvidencia = new Set(
      (documento.evidencias || []).map((registro) => idDe(registro.equipo))
    );
    const cargaExtendida = Date.now() > fechaLimite && equiposConEvidencia.size === 0;
    if (Date.now() > fechaLimite && !cargaExtendida) {
      throw new ErrorSolicitud('El plazo de evidencia venció y la partida ya fue adjudicada.', 409);
    }
    if (cargaExtendida) reglas.permitirCargaExtendida = true;
    ejecutarReglasDominio(() => partida.agregarEvidencia(
      capitanDocumento,
      { equipo: capitanDocumento.equipo, evidencia },
      reglas
    ));
    if (cargaExtendida) {
      ejecutarReglasDominio(() => partida.adjudicarVictoriaPorEvidencia(capitanDocumento.equipo));
    }
  }, ({ torneo, partida }) => notificarGanadorSiProcede(torneo, partida));
});

router.post('/:id/resultado', async (req, res) => {
  await modificarPartida(req, res, 'Error al reportar resultado', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    if (!documento.fechaFin) {
      throw new ErrorSolicitud('Finaliza la partida antes de reportar el marcador.', 409);
    }
    const capitanDocumento = await obtenerCapitanParticipante(usuario, documento, partida);
    if (!partida.evidencias.some((registro) => registro.equipo === capitanDocumento.equipo)) {
      throw new ErrorSolicitud('Sube evidencia de tu equipo antes de reportar el marcador.', 409);
    }
    const { marcadorPropio, marcadorRival } = req.body || {};
    ejecutarReglasDominio(() => partida.registrarResultado(
      capitanDocumento,
      marcadorPropio,
      marcadorRival
    ));
  }, ({ torneo, partida }) => notificarGanadorSiProcede(torneo, partida));
});

router.post('/:id/disputa', async (req, res) => {
  await modificarPartida(req, res, 'Error al abrir disputa', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    if (!documento.fechaFin) {
      throw new ErrorSolicitud('Finaliza la partida antes de abrir una disputa.', 409);
    }
    const capitanDocumento = await obtenerCapitanParticipante(usuario, documento, partida);
    if (!partida.evidencias.some((registro) => registro.equipo === capitanDocumento.equipo)) {
      throw new ErrorSolicitud('Sube evidencia de tu equipo antes de abrir una disputa.', 409);
    }
    const motivo = req.body && req.body.motivo;
    if (typeof motivo !== 'string' || !motivo.trim()) {
      throw new ErrorSolicitud('Describe el motivo de la disputa.', 400);
    }
    ejecutarReglasDominio(() => partida.abrirDisputa(capitanDocumento, motivo.trim()));
  });
});

router.post('/:id/dictamen', async (req, res) => {
  await modificarPartida(req, res, 'Error al emitir dictamen', async ({ torneo, documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['ARBITRO']);
    if (idDe(torneo.arbitroAsignado) !== idDe(usuario)) {
      throw new ErrorSolicitud('Solo el árbitro asignado a este torneo puede emitir dictámenes.', 403);
    }
    if (!partida.disputa) throw new ErrorSolicitud('La partida no tiene una disputa abierta.', 409);
    const { equipoGanadorId, justificacion } = req.body || {};
    const ganador = partida.equipos.find((equipo) => equipo.id === equipoGanadorId);
    if (typeof justificacion !== 'string' || !justificacion.trim()) {
      throw new ErrorSolicitud('La justificación del dictamen es obligatoria.', 400);
    }
    const arbitro = new Arbitro(String(usuario._id), usuario.nombre, usuario.correo);
    ejecutarReglasDominio(() => arbitro.asignarDisputa(partida.disputa));
    ejecutarReglasDominio(() => partida.disputa.resolver(arbitro, ganador, justificacion.trim()));
  }, ({ torneo, partida }) => notificarGanadorSiProcede(torneo, partida));
});

async function procesarVencimientos() {
  if (procesandoVencimientosEvidencia) return;
  procesandoVencimientosEvidencia = true;
  try {
    const torneos = await TorneoPersistido.find({ estado: 'EN_CURSO' }).populate(populatePartidas);
    for (const torneo of torneos) {
      for (const ronda of torneo.rondas) {
        for (const partida of ronda.partidas) {
          try {
            await resolverVencimientoEvidencia(torneo, ronda, partida);
          } catch (error) {
            console.error(`Error al resolver evidencia vencida en ${partida.id}:`, error);
          }
        }
      }
    }
  } finally {
    procesandoVencimientosEvidencia = false;
  }
}

router.procesarVencimientosEvidencia = procesarVencimientos;

module.exports = router;

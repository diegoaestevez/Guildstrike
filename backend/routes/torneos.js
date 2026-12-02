const express = require('express');
const mongoose = require('mongoose');
const TorneoEliminacionSimple = require('../models/TorneoEliminacionSimple');
const EquipoPersistido = require('../persistence/Equipo');
const TorneoPersistido = require('../persistence/Torneo');
const UsuarioPersistido = require('../persistence/Usuario');
const { crearEquipoDominio, crearTorneoDominio } = require('../services/dominioPersistencia');
const { validarInscripcionEquipo } = require('../services/validarInscripcionTorneo');
const {
  ErrorSolicitud,
  obtenerUsuario,
  ejecutarReglasDominio,
  enviarError
} = require('../services/solicitudUsuario');
const {
  notificarPartidaProgramada,
  notificacionDto
} = require('../services/notificacionesAdmin');
const {
  notificarAperturaTorneo,
  notificarParticipantesTorneo
} = require('../services/notificacionesUsuario');

const router = express.Router();
const populateTorneo = [
  { path: 'creadoPor', select: 'nombre correo rol' },
  { path: 'arbitroAsignado', select: 'nombre correo rol' },
  { path: 'arbitroHistorico', select: 'nombre correo rol' },
  { path: 'campeon', select: 'nombre juego' },
  { path: 'equipos', populate: { path: 'capitan', select: 'nombre correo' } },
  { path: 'equiposHistoricos', populate: { path: 'capitan', select: 'nombre correo' } },
  { path: 'rondas.partidas.equipos', select: 'nombre juego' },
  { path: 'rondas.paseAutomatico', select: 'nombre juego' }
];

function torneoDto(torneo) {
  const equiposVisibles = torneo.equipos.length ? torneo.equipos : torneo.equiposHistoricos;
  return {
    id: String(torneo._id),
    nombre: torneo.nombre,
    juego: torneo.juego || 'Valorant',
    formato: torneo.formato,
    estado: torneo.estado,
    tamanoMinimoEquipo: torneo.tamanoMinimoEquipo || 4,
    arbitroAsignado: torneo.arbitroAsignado
      ? {
        id: String(torneo.arbitroAsignado._id || torneo.arbitroAsignado),
        nombre: torneo.arbitroAsignado.nombre || '',
        correo: torneo.arbitroAsignado.correo || ''
      }
      : null,
    arbitroHistorico: torneo.arbitroHistorico
      ? {
        id: String(torneo.arbitroHistorico._id || torneo.arbitroHistorico),
        nombre: torneo.arbitroHistorico.nombre || '',
        correo: torneo.arbitroHistorico.correo || ''
      }
      : null,
    campeon: torneo.campeon
      ? {
        id: String(torneo.campeon._id || torneo.campeon),
        nombre: torneo.campeonNombre || torneo.campeon.nombre || ''
      }
      : null,
    finalizadoEn: torneo.finalizadoEn || null,
    creadoPor: torneo.creadoPor
      ? { id: String(torneo.creadoPor._id), nombre: torneo.creadoPor.nombre }
      : null,
    equipos: (equiposVisibles || []).map((equipo) => ({
      id: String(equipo._id),
      nombre: equipo.nombre,
      juego: equipo.juego
    })),
    rondas: (torneo.rondas || []).map((ronda) => ({
      numero: ronda.numero,
      paseAutomatico: ronda.paseAutomatico
        ? { id: String(ronda.paseAutomatico._id), nombre: ronda.paseAutomatico.nombre }
        : null,
      partidas: (ronda.partidas || []).map((partida) => ({
        id: partida.id,
        equipos: partida.equipos.map((equipo, indice) => ({
          id: String(equipo._id),
          nombre: partida.nombresEquipos && partida.nombresEquipos[indice]
            || equipo.nombre
        })),
        fechaProgramada: partida.fechaProgramada,
        estado: partida.estado
      }))
    })),
    creadoEn: torneo.createdAt
  };
}

async function cargarTorneoConEquipos(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new ErrorSolicitud('El identificador del torneo no es válido.', 400);
  }
  const torneo = await TorneoPersistido.findById(id).populate({
    path: 'equipos',
    populate: { path: 'capitan' }
  });
  if (!torneo) throw new ErrorSolicitud('No se encontró el torneo.', 404);
  return torneo;
}

router.get('/', async (req, res) => {
  try {
    const torneos = await TorneoPersistido.find().populate(populateTorneo).sort({ createdAt: -1 });
    res.json({ ok: true, torneos: torneos.map(torneoDto) });
  } catch (error) {
    enviarError(res, error, 'Error al consultar torneos');
  }
});

router.get('/:id', async (req, res) => {
  try {
    const torneo = await cargarTorneoConEquipos(req.params.id);
    await torneo.populate(populateTorneo);
    res.json({ ok: true, torneo: torneoDto(torneo) });
  } catch (error) {
    enviarError(res, error, 'Error al consultar torneo');
  }
});

router.get('/:id/arbitros-disponibles', async (req, res) => {
  try {
    await obtenerUsuario(req, ['ADMINISTRADOR']);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador del torneo no es válido.', 400);
    }

    const torneo = await TorneoPersistido.findById(req.params.id)
      .populate('arbitroAsignado', 'nombre correo rol');
    if (!torneo) throw new ErrorSolicitud('No se encontró el torneo.', 404);
    if (torneo.estado === 'FINALIZADO') {
      throw new ErrorSolicitud('El torneo ya finalizó y su árbitro fue liberado.', 409);
    }
    const arbitrosOcupados = await TorneoPersistido.distinct('arbitroAsignado', {
      _id: { $ne: torneo._id },
      estado: { $in: ['ACTIVO', 'EN_CURSO'] },
      arbitroAsignado: { $ne: null }
    });
    const arbitros = await UsuarioPersistido.find({
      rol: 'ARBITRO',
      _id: { $nin: arbitrosOcupados }
    }).select('nombre correo').sort({ nombre: 1 });
    res.json({
      ok: true,
      arbitroAsignado: torneo.arbitroAsignado
        ? {
          id: String(torneo.arbitroAsignado._id),
          nombre: torneo.arbitroAsignado.nombre,
          correo: torneo.arbitroAsignado.correo
        }
        : null,
      arbitrosDisponibles: arbitros
        .filter((arbitro) => !torneo.arbitroAsignado
          || String(arbitro._id) !== String(torneo.arbitroAsignado._id))
        .map((arbitro) => ({
          id: String(arbitro._id),
          nombre: arbitro.nombre,
          correo: arbitro.correo
        }))
    });
  } catch (error) {
    enviarError(res, error, 'Error al consultar árbitros disponibles');
  }
});

router.put('/:id/arbitro', async (req, res) => {
  let sesion;
  try {
    await obtenerUsuario(req, ['ADMINISTRADOR']);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador del torneo no es válido.', 400);
    }
    const { arbitroId } = req.body || {};
    if (!mongoose.isValidObjectId(arbitroId)) {
      throw new ErrorSolicitud('Selecciona un árbitro disponible.', 400);
    }

    sesion = await mongoose.startSession();
    let actualizado;
    await sesion.withTransaction(async () => {
      const arbitro = await UsuarioPersistido.findOne({
        _id: arbitroId,
        rol: 'ARBITRO'
      }).session(sesion);
      if (!arbitro) throw new ErrorSolicitud('La cuenta seleccionada no es un árbitro válido.', 400);

      const torneo = await TorneoPersistido.findById(req.params.id).session(sesion);
      if (!torneo) throw new ErrorSolicitud('No se encontró el torneo.', 404);
      if (torneo.estado === 'FINALIZADO') {
        throw new ErrorSolicitud('El torneo ya finalizó y no admite cambios de árbitro.', 409);
      }
      const asignacionHistorica = await TorneoPersistido.findOne({
        estado: 'FINALIZADO',
        arbitroAsignado: arbitro._id
      }).session(sesion);
      if (asignacionHistorica) {
        asignacionHistorica.arbitroHistorico = asignacionHistorica.arbitroHistorico
          || asignacionHistorica.arbitroAsignado;
        asignacionHistorica.arbitroAsignado = null;
        await asignacionHistorica.save({ session: sesion });
      }
      const asignadoEnOtroTorneo = await TorneoPersistido.exists({
        _id: { $ne: torneo._id },
        estado: { $in: ['ACTIVO', 'EN_CURSO'] },
        arbitroAsignado: arbitro._id
      }).session(sesion);
      if (asignadoEnOtroTorneo) {
        throw new ErrorSolicitud('Ese árbitro ya está asignado a otro torneo.', 409);
      }

      actualizado = await TorneoPersistido.findOneAndUpdate(
        { _id: torneo._id },
        { $set: { arbitroAsignado: arbitro._id } },
        { new: true, session: sesion }
      ).populate(populateTorneo);
    });
    await sesion.endSession();
    sesion = null;
    res.json({ ok: true, torneo: torneoDto(actualizado) });
  } catch (error) {
    if (sesion) await sesion.endSession();
    if (error.code === 11000) {
      error.estado = 409;
      error.message = 'Ese árbitro ya está asignado a otro torneo.';
    }
    enviarError(res, error, 'Error al asignar árbitro');
  }
});

router.post('/', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['ADMINISTRADOR']);
    const { nombre, juego, tamanoMinimoEquipo = 4 } = req.body || {};
    if (typeof nombre !== 'string' || !nombre.trim()) {
      throw new ErrorSolicitud('El nombre del torneo es obligatorio.', 400);
    }
    if (typeof juego !== 'string' || !juego.trim() || juego.trim().length > 60) {
      throw new ErrorSolicitud('Indica un juego válido de hasta 60 caracteres.', 400);
    }
    if (!Number.isInteger(tamanoMinimoEquipo) || tamanoMinimoEquipo < 4 || tamanoMinimoEquipo > 9) {
      throw new ErrorSolicitud('El roster mínimo debe ser de 4 a 9 jugadores, incluyendo al capitán.', 400);
    }

    const id = new mongoose.Types.ObjectId();
    const dominio = new TorneoEliminacionSimple(id.toString(), nombre.trim());
    const torneo = await TorneoPersistido.create({
      _id: dominio.id,
      nombre: dominio.nombre,
      juego: juego.trim(),
      formato: 'ELIMINACION_SIMPLE',
      estado: dominio.estado,
      creadoPor: usuario._id,
      tamanoMinimoEquipo
    });
    const notificaciones = await notificarAperturaTorneo(torneo);
    await torneo.populate(populateTorneo);
    res.status(201).json({
      ok: true,
      torneo: torneoDto(torneo),
      capitanesNotificados: notificaciones.length
    });
  } catch (error) {
    enviarError(res, error, 'Error al crear torneo');
  }
});

router.post('/:id/inscribir', async (req, res) => {
  let sesion;
  try {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const { equipoId } = req.body || {};
    if (!mongoose.isValidObjectId(equipoId)) {
      throw new ErrorSolicitud('Selecciona un equipo válido para inscribir.', 400);
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador del torneo no es válido.', 400);
    }
    sesion = await mongoose.startSession();
    let actualizado;
    await sesion.withTransaction(async () => {
      const equipoDocumento = await EquipoPersistido.findById(equipoId)
        .populate('capitan')
        .session(sesion);
      if (!equipoDocumento) throw new ErrorSolicitud('No se encontró el equipo.', 404);
      if (String(equipoDocumento.capitan._id) !== String(usuario._id)) {
        throw new ErrorSolicitud('Solo puedes inscribir un equipo que lideras.', 403);
      }

      const torneoDocumento = await TorneoPersistido.findById(req.params.id)
        .populate({ path: 'equipos', populate: { path: 'capitan' } })
        .session(sesion);
      if (!torneoDocumento) throw new ErrorSolicitud('No se encontró el torneo.', 404);
      if (torneoDocumento.estado !== 'ACTIVO') {
        throw new ErrorSolicitud('El torneo ya no acepta inscripciones.', 409);
      }
      if (equipoDocumento.integrantes.length + 1 < torneoDocumento.tamanoMinimoEquipo) {
        throw new ErrorSolicitud(
          `Este torneo requiere equipos de al menos ${torneoDocumento.tamanoMinimoEquipo} jugadores, incluyendo al capitán.`,
          400
        );
      }
      if (torneoDocumento.equipos.some((equipo) => String(equipo._id) === String(equipoDocumento._id))) {
        throw new ErrorSolicitud('El equipo ya está inscrito en este torneo.', 409);
      }

      const equiposInscritos = await EquipoPersistido.find({
        _id: { $in: torneoDocumento.equipos.map((equipo) => equipo._id) }
      }).populate('capitan', 'nombre correo').session(sesion);
      ejecutarReglasDominio(() => validarInscripcionEquipo(
        equipoDocumento,
        equiposInscritos,
        torneoDocumento.juego || 'Valorant'
      ));

      const equiposDominio = torneoDocumento.equipos.map(crearEquipoDominio);
      const torneo = ejecutarReglasDominio(() => crearTorneoDominio(torneoDocumento, equiposDominio));
      ejecutarReglasDominio(() => torneo.inscribirEquipo(ejecutarReglasDominio(
        () => crearEquipoDominio(equipoDocumento)
      )));

      actualizado = await TorneoPersistido.findOneAndUpdate(
        {
          _id: torneoDocumento._id,
          estado: 'ACTIVO',
          equipos: { $ne: equipoDocumento._id }
        },
        { $addToSet: { equipos: equipoDocumento._id } },
        { new: true, session: sesion }
      );
      if (!actualizado) {
        throw new ErrorSolicitud('El torneo ya cerró inscripciones o el equipo ya está inscrito.', 409);
      }
    });
    await sesion.endSession();
    sesion = null;
    await actualizado.populate(populateTorneo);
    await notificarParticipantesTorneo(
      actualizado,
      'TORNEO_EQUIPO_INSCRITO',
      'Tournament roster updated',
      `A team has registered for ${actualizado.nombre}.`
    );
    res.json({ ok: true, torneo: torneoDto(actualizado) });
  } catch (error) {
    if (sesion) await sesion.endSession();
    enviarError(res, error, 'Error al inscribir equipo');
  }
});

router.post('/:id/cerrar-inscripciones', async (req, res) => {
  let sesion;
  try {
    const administrador = await obtenerUsuario(req, ['ADMINISTRADOR']);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador del torneo no es válido.', 400);
    }
    sesion = await mongoose.startSession();
    let actualizado;
    await sesion.withTransaction(async () => {
      const torneoDocumento = await TorneoPersistido.findById(req.params.id)
        .populate({ path: 'equipos', populate: { path: 'capitan' } })
        .session(sesion);
      if (!torneoDocumento) throw new ErrorSolicitud('No se encontró el torneo.', 404);
      if (torneoDocumento.estado !== 'ACTIVO') {
        throw new ErrorSolicitud('El torneo ya no acepta cambios.', 409);
      }

      const equiposInscritos = await EquipoPersistido.find({
        _id: { $in: torneoDocumento.equipos.map((equipo) => equipo._id) }
      }).populate('capitan', 'nombre correo').session(sesion);
      const validados = [];
      equiposInscritos.forEach((equipo) => {
        ejecutarReglasDominio(() => validarInscripcionEquipo(
          equipo,
          validados,
          torneoDocumento.juego || 'Valorant'
        ));
        validados.push(equipo);
      });

      const equiposDominio = torneoDocumento.equipos.map(crearEquipoDominio);
      const torneo = ejecutarReglasDominio(() => crearTorneoDominio(torneoDocumento, equiposDominio));
      const ronda = ejecutarReglasDominio(() => torneo.cerrarInscripciones());
      const actualizacion = {
        estado: torneo.estado,
        rondas: [{
          numero: ronda.numero,
          partidas: ronda.partidas.map((partida) => ({
            id: `${torneoDocumento._id}-${partida.id}`, // id único por torneo
            equipos: partida.equipos.map((equipo) => equipo.id),
            nombresEquipos: partida.equipos.map((equipo) => equipo.nombre),
            fechaProgramada: partida.fechaProgramada,
            estado: partida.estado
          })),
          paseAutomatico: ronda.paseAutomatico ? ronda.paseAutomatico.id : null
        }]
      };
      actualizado = await TorneoPersistido.findOneAndUpdate(
        { _id: torneoDocumento._id, estado: 'ACTIVO' },
        { $set: actualizacion },
        { new: true, runValidators: true, session: sesion }
      ).populate(populateTorneo);

      if (!actualizado) {
        throw new ErrorSolicitud('El torneo ya no acepta cambios.', 409);
      }
    });
    await sesion.endSession();
    sesion = null;

    const notificaciones = await Promise.all(actualizado.rondas.flatMap((ronda) => (
      ronda.partidas.map((partida) => notificarPartidaProgramada({
        torneo: actualizado,
        partida,
        administradorId: administrador._id
      }))
    )));
    await notificarParticipantesTorneo(
      actualizado,
      'TORNEO_INSCRIPCIONES_CERRADAS',
      'Tournament bracket is ready',
      `Registration for ${actualizado.nombre} is closed and the bracket has been generated.`
    );
    res.json({
      ok: true,
      torneo: torneoDto(actualizado),
      notificaciones: notificaciones.map(notificacionDto)
    });
  } catch (error) {
    if (sesion) await sesion.endSession();
    enviarError(res, error, 'Error al cerrar inscripciones');
  }
});

module.exports = router;

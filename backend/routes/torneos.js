const express = require('express');
const mongoose = require('mongoose');
const TorneoEliminacionSimple = require('../models/TorneoEliminacionSimple');
const EquipoPersistido = require('../persistence/Equipo');
const TorneoPersistido = require('../persistence/Torneo');
const { crearEquipoDominio, crearTorneoDominio } = require('../services/dominioPersistencia');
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
  { path: 'equipos', populate: { path: 'capitan', select: 'nombre correo' } },
  { path: 'rondas.partidas.equipos', select: 'nombre juego' },
  { path: 'rondas.paseAutomatico', select: 'nombre juego' }
];

function torneoDto(torneo) {
  return {
    id: String(torneo._id),
    nombre: torneo.nombre,
    formato: torneo.formato,
    estado: torneo.estado,
    tamanoMinimoEquipo: torneo.tamanoMinimoEquipo || 4,
    creadoPor: torneo.creadoPor
      ? { id: String(torneo.creadoPor._id), nombre: torneo.creadoPor.nombre }
      : null,
    equipos: (torneo.equipos || []).map((equipo) => ({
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
        equipos: partida.equipos.map((equipo) => ({
          id: String(equipo._id),
          nombre: equipo.nombre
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

router.post('/', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['ADMINISTRADOR']);
    const { nombre, tamanoMinimoEquipo = 4 } = req.body || {};
    if (typeof nombre !== 'string' || !nombre.trim()) {
      throw new ErrorSolicitud('El nombre del torneo es obligatorio.', 400);
    }
    if (!Number.isInteger(tamanoMinimoEquipo) || tamanoMinimoEquipo < 4 || tamanoMinimoEquipo > 9) {
      throw new ErrorSolicitud('El roster mínimo debe ser de 4 a 9 jugadores, incluyendo al capitán.', 400);
    }

    const id = new mongoose.Types.ObjectId();
    const dominio = new TorneoEliminacionSimple(id.toString(), nombre.trim());
    const torneo = await TorneoPersistido.create({
      _id: dominio.id,
      nombre: dominio.nombre,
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
  try {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const { equipoId } = req.body || {};
    if (!mongoose.isValidObjectId(equipoId)) {
      throw new ErrorSolicitud('Selecciona un equipo válido para inscribir.', 400);
    }

    const equipoDocumento = await EquipoPersistido.findById(equipoId).populate('capitan');
    if (!equipoDocumento) throw new ErrorSolicitud('No se encontró el equipo.', 404);
    if (String(equipoDocumento.capitan._id) !== String(usuario._id)) {
      throw new ErrorSolicitud('Solo puedes inscribir un equipo que lideras.', 403);
    }

    const torneoDocumento = await cargarTorneoConEquipos(req.params.id);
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
    const equiposDominio = torneoDocumento.equipos.map(crearEquipoDominio);
    const torneo = ejecutarReglasDominio(() => crearTorneoDominio(torneoDocumento, equiposDominio));
    ejecutarReglasDominio(() => torneo.inscribirEquipo(ejecutarReglasDominio(
      () => crearEquipoDominio(equipoDocumento)
    )));

    const actualizado = await TorneoPersistido.findOneAndUpdate(
      {
        _id: torneoDocumento._id,
        estado: 'ACTIVO',
        equipos: { $ne: equipoDocumento._id }
      },
      { $addToSet: { equipos: equipoDocumento._id } },
      { new: true }
    ).populate(populateTorneo);

    if (!actualizado) {
      throw new ErrorSolicitud('El torneo ya cerró inscripciones o el equipo ya está inscrito.', 409);
    }
    await notificarParticipantesTorneo(
      actualizado,
      'TORNEO_EQUIPO_INSCRITO',
      'Tournament roster updated',
      `A team has registered for ${actualizado.nombre}.`
    );
    res.json({ ok: true, torneo: torneoDto(actualizado) });
  } catch (error) {
    enviarError(res, error, 'Error al inscribir equipo');
  }
});

router.post('/:id/cerrar-inscripciones', async (req, res) => {
  try {
    const administrador = await obtenerUsuario(req, ['ADMINISTRADOR']);
    const torneoDocumento = await cargarTorneoConEquipos(req.params.id);
    if (torneoDocumento.estado !== 'ACTIVO') {
      throw new ErrorSolicitud('El torneo ya no acepta cambios.', 409);
    }
    const equiposDominio = torneoDocumento.equipos.map(crearEquipoDominio);
    const torneo = ejecutarReglasDominio(() => crearTorneoDominio(torneoDocumento, equiposDominio));
    const ronda = ejecutarReglasDominio(() => torneo.cerrarInscripciones());

    const actualizacion = {
      estado: torneo.estado,
      rondas: [{
        numero: ronda.numero,
        partidas: ronda.partidas.map((partida) => ({
          id: partida.id,
          equipos: partida.equipos.map((equipo) => equipo.id),
          fechaProgramada: partida.fechaProgramada,
          estado: partida.estado
        })),
        paseAutomatico: ronda.paseAutomatico ? ronda.paseAutomatico.id : null
      }]
    };
    const actualizado = await TorneoPersistido.findOneAndUpdate(
      { _id: torneoDocumento._id, estado: 'ACTIVO' },
      { $set: actualizacion },
      { new: true, runValidators: true }
    ).populate(populateTorneo);

    if (!actualizado) {
      throw new ErrorSolicitud('El torneo ya no acepta cambios.', 409);
    }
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
    enviarError(res, error, 'Error al cerrar inscripciones');
  }
});

module.exports = router;

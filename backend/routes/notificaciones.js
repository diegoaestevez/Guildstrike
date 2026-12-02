const express = require('express');
const mongoose = require('mongoose');
const Integrante = require('../models/Integrante');
const EquipoPersistido = require('../persistence/Equipo');
const NotificacionUsuario = require('../persistence/NotificacionUsuario');
const TorneoPersistido = require('../persistence/Torneo');
const { crearEquipoDominio } = require('../services/dominioPersistencia');
const { validarInscripcionEquipo } = require('../services/validarInscripcionTorneo');
const {
  ErrorSolicitud,
  obtenerUsuario,
  ejecutarReglasDominio,
  enviarError
} = require('../services/solicitudUsuario');
const { notificacionUsuarioDto } = require('../services/notificacionesUsuario');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req);
    const notificaciones = await NotificacionUsuario.find({ destinatario: usuario._id })
      .populate('equipo', 'nombre')
      .populate('torneo', 'nombre')
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({
      ok: true,
      notificaciones: notificaciones.map(notificacionUsuarioDto),
      noLeidas: notificaciones.filter((notificacion) => !notificacion.leida).length
    });
  } catch (error) {
    enviarError(res, error, 'Error al consultar notificaciones del usuario');
  }
});

router.post('/:id/leida', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador de notificación no es válido.', 400);
    }
    const notificacion = await NotificacionUsuario.findOneAndUpdate(
      { _id: req.params.id, destinatario: usuario._id },
      { $set: { leida: true } },
      { new: true }
    )
      .populate('equipo', 'nombre')
      .populate('torneo', 'nombre');
    if (!notificacion) throw new ErrorSolicitud('No se encontró la notificación.', 404);
    res.json({ ok: true, notificacion: notificacionUsuarioDto(notificacion) });
  } catch (error) {
    enviarError(res, error, 'Error al marcar notificación como leída');
  }
});

router.post('/:id/rechazar', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador de notificación no es válido.', 400);
    }
    const invitacion = await NotificacionUsuario.findOneAndUpdate(
      {
        _id: req.params.id,
        destinatario: usuario._id,
        tipo: 'INVITACION_EQUIPO',
        estado: 'PENDIENTE'
      },
      { $set: { estado: 'RECHAZADA', leida: true } },
      { new: true }
    )
      .populate('equipo', 'nombre')
      .populate('torneo', 'nombre');
    if (!invitacion) {
      throw new ErrorSolicitud('La invitación ya no está pendiente o no te pertenece.', 409);
    }
    res.json({ ok: true, notificacion: notificacionUsuarioDto(invitacion) });
  } catch (error) {
    enviarError(res, error, 'Error al rechazar invitación');
  }
});

router.post('/:id/aceptar', async (req, res) => {
  let sesion;
  try {
    const usuario = await obtenerUsuario(req);
    if (usuario.rol === 'ADMINISTRADOR') {
      throw new ErrorSolicitud('Las cuentas de Administrador no pueden aceptar invitaciones a equipos.', 403);
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador de notificación no es válido.', 400);
    }

    sesion = await mongoose.startSession();
    let invitacionActualizada;
    await sesion.withTransaction(async () => {
      const invitacion = await NotificacionUsuario.findOne({
        _id: req.params.id,
        destinatario: usuario._id,
        tipo: 'INVITACION_EQUIPO',
        estado: 'PENDIENTE'
      }).session(sesion);
      if (!invitacion) {
        throw new ErrorSolicitud('La invitación ya no está pendiente o no te pertenece.', 409);
      }

      const equipoDocumento = await EquipoPersistido.findById(invitacion.equipo)
        .populate('capitan')
        .session(sesion);
      if (!equipoDocumento) throw new ErrorSolicitud('El equipo invitante ya no existe.', 404);
      if (String(equipoDocumento.capitan._id) === String(usuario._id)
        || equipoDocumento.integrantes.some((integrante) => integrante.correo === usuario.correo)) {
        throw new ErrorSolicitud('Esta cuenta ya pertenece al equipo.', 409);
      }

      const tamanoMaximo = equipoDocumento.tamanoEquipo || 9;
      if (equipoDocumento.integrantes.length + 1 >= tamanoMaximo) {
        throw new ErrorSolicitud('El equipo ya alcanzó el tamaño seleccionado.', 409);
      }

      const torneosActivos = await TorneoPersistido.find({
        estado: { $in: ['ACTIVO', 'EN_CURSO'] },
        equipos: equipoDocumento._id
      }).session(sesion);
      for (const torneo of torneosActivos) {
        await TorneoPersistido.updateOne(
          { _id: torneo._id },
          { $inc: { rosterRevision: 1 } },
          { session: sesion }
        );
        const equiposRivales = await EquipoPersistido.find({
          _id: { $in: torneo.equipos.filter(
            (id) => String(id) !== String(equipoDocumento._id)
          ) }
        }).populate('capitan', 'nombre correo').session(sesion);
        ejecutarReglasDominio(() => validarInscripcionEquipo(
          equipoDocumento,
          equiposRivales,
          torneo.juego || 'Valorant'
        ));
      }

      const equipoDominio = ejecutarReglasDominio(() => crearEquipoDominio(equipoDocumento));
      const integrante = new Integrante(String(usuario._id), usuario.nombre, usuario.correo);
      ejecutarReglasDominio(() => equipoDominio.agregarIntegrante(integrante));
      equipoDocumento.integrantes.push({
        _id: integrante.id,
        nombre: integrante.nombre,
        correo: integrante.correo
      });
      await equipoDocumento.save({ session: sesion });

      invitacion.estado = 'ACEPTADA';
      invitacion.leida = true;
      await invitacion.save({ session: sesion });
      await NotificacionUsuario.create([{
        destinatario: equipoDocumento.capitan._id,
        emisor: usuario._id,
        tipo: 'INVITACION_ACEPTADA',
        titulo: 'Team invitation accepted',
        contenido: `${usuario.nombre} accepted the invitation to join ${equipoDocumento.nombre}.`,
        equipo: equipoDocumento._id,
        estado: 'INFORMATIVA'
      }], { session: sesion });

      invitacionActualizada = invitacion;
    });

    await invitacionActualizada.populate('equipo', 'nombre');
    res.json({
      ok: true,
      equipoId: String(invitacionActualizada.equipo._id),
      notificacion: notificacionUsuarioDto(invitacionActualizada)
    });
  } catch (error) {
    enviarError(res, error, 'Error al aceptar invitación');
  } finally {
    if (sesion) await sesion.endSession();
  }
});

module.exports = router;

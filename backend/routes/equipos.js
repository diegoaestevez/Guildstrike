const express = require('express');
const mongoose = require('mongoose');
const Capitan = require('../models/Capitan');
const Equipo = require('../models/Equipo');
const Integrante = require('../models/Integrante');
const UsuarioPersistido = require('../persistence/Usuario');
const EquipoPersistido = require('../persistence/Equipo');
const TorneoPersistido = require('../persistence/Torneo');
const NotificacionUsuario = require('../persistence/NotificacionUsuario');
const { crearEquipoDominio } = require('../services/dominioPersistencia');
const {
  ErrorSolicitud,
  obtenerUsuario,
  ejecutarReglasDominio,
  enviarError
} = require('../services/solicitudUsuario');

const router = express.Router();
const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let migracionIndiceCapitan;

function permitirVariosEquiposPorCapitan() {
  if (!migracionIndiceCapitan) {
    migracionIndiceCapitan = (async () => {
      await EquipoPersistido.init();
      const indices = await EquipoPersistido.collection.indexes();
      const indiceUnicoCapitan = indices.find((indice) => (
        indice.unique
        && Object.keys(indice.key).length === 1
        && indice.key.capitan === 1
      ));
      if (indiceUnicoCapitan) {
        await EquipoPersistido.collection.dropIndex(indiceUnicoCapitan.name);
      }
    })().catch((error) => {
      migracionIndiceCapitan = null;
      throw error;
    });
  }
  return migracionIndiceCapitan;
}

function equipoDto(equipo) {
  return {
    id: String(equipo._id),
    nombre: equipo.nombre,
    juego: equipo.juego,
    tamanoEquipo: equipo.tamanoEquipo || null,
    capitan: {
      id: String(equipo.capitan._id),
      nombre: equipo.capitan.nombre,
      correo: equipo.capitan.correo
    },
    integrantes: equipo.integrantes.map((integrante) => ({
      id: String(integrante._id),
      nombre: integrante.nombre,
      correo: integrante.correo
    })),
    creadoEn: equipo.createdAt
  };
}

function validarNombre(nombre, campo) {
  if (typeof nombre !== 'string' || !nombre.trim()) {
    throw new ErrorSolicitud(`${campo} es obligatorio.`, 400);
  }
}

router.get('/', async (req, res) => {
  try {
    const filtro = {};
    if (req.query.usuarioId) {
      const usuario = await obtenerUsuario(req);
      filtro.$or = [
        { capitan: usuario._id },
        { 'integrantes.correo': usuario.correo.toLowerCase() }
      ];
    }
    const equipos = await EquipoPersistido.find(filtro)
      .populate('capitan', 'nombre correo')
      .sort({ createdAt: -1 });
    res.json({ ok: true, equipos: equipos.map(equipoDto) });
  } catch (error) {
    enviarError(res, error, 'Error al consultar equipos');
  }
});

router.post('/', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const {
      nombre,
      juego,
      invitados,
      tamanoEquipo
    } = req.body || {};
    const correosInvitados = Array.isArray(invitados)
      ? invitados.map((invitado) => typeof invitado === 'string' ? invitado : invitado && invitado.correo)
      : [];
    validarNombre(nombre, 'El nombre del equipo');
    if (nombre.trim().length > 40) {
      throw new ErrorSolicitud('El nombre del equipo no puede exceder 40 caracteres.', 400);
    }
    if (typeof juego !== 'string' || !juego.trim() || juego.trim().length > 60) {
      throw new ErrorSolicitud('Indica un juego válido de hasta 60 caracteres.', 400);
    }
    if (!Number.isInteger(tamanoEquipo) || tamanoEquipo < 4 || tamanoEquipo > 9
      || correosInvitados.length !== tamanoEquipo - 1) {
      throw new ErrorSolicitud(
        'Selecciona un tamaño de 4 a 9 jugadores, incluyendo al capitán, e invita a los demás.',
        400
      );
    }
    if (correosInvitados.some((correo) => (
      typeof correo !== 'string' || !correoValido.test(correo.trim())
    ))) {
      throw new ErrorSolicitud('Cada invitación requiere el correo de una cuenta registrada.', 400);
    }

    const correosNormalizados = correosInvitados.map((correo) => correo.trim().toLowerCase());
    if (new Set(correosNormalizados).size !== correosNormalizados.length
      || correosNormalizados.includes(usuario.correo.toLowerCase())) {
      throw new ErrorSolicitud('Los correos invitados deben ser únicos y distintos al del capitán.', 400);
    }
    const usuariosInvitados = await UsuarioPersistido.find({ correo: { $in: correosNormalizados } });
    const usuariosPorCorreo = new Map(usuariosInvitados.map((invitado) => [invitado.correo, invitado]));
    const noRegistrados = correosNormalizados.filter((correo) => !usuariosPorCorreo.has(correo));
    if (noRegistrados.length) {
      throw new ErrorSolicitud(`No existe una cuenta registrada para: ${noRegistrados.join(', ')}.`, 404);
    }
    if (usuariosInvitados.some((invitado) => invitado.rol === 'ADMINISTRADOR')) {
      throw new ErrorSolicitud('No se puede invitar a una cuenta de Administrador al roster.', 403);
    }

    const equipo = ejecutarReglasDominio(() => {
      const capitan = new Capitan(String(usuario._id), usuario.nombre, usuario.correo);
      const equipoDominio = new Equipo(new mongoose.Types.ObjectId().toString(), nombre.trim(), capitan);
      usuariosInvitados.forEach((invitado) => {
        equipoDominio.agregarIntegrante(
          new Integrante(String(invitado._id), invitado.nombre, invitado.correo)
        );
      });
      return equipoDominio;
    });
    if (!equipo.esValido()) {
      throw new ErrorSolicitud('El equipo debe tener entre 4 y 9 jugadores, incluyendo al capitán.', 400);
    }

    const sesion = await mongoose.startSession();
    let guardado;
    try {
      await permitirVariosEquiposPorCapitan();
      await sesion.withTransaction(async () => {
        [guardado] = await EquipoPersistido.create([{
          _id: equipo.id,
          nombre: equipo.nombre,
          juego: juego.trim(),
          capitan: usuario._id,
          tamanoEquipo,
          integrantes: []
        }], { session: sesion });
        await NotificacionUsuario.insertMany(usuariosInvitados.map((invitado) => ({
          destinatario: invitado._id,
          emisor: usuario._id,
          tipo: 'INVITACION_EQUIPO',
          titulo: 'Team invitation',
          contenido: `${usuario.nombre} invited you to join ${equipo.nombre}.`,
          equipo: guardado._id,
          estado: 'PENDIENTE'
        })), { session: sesion });
      });
    } finally {
      await sesion.endSession();
    }
    const resultado = await guardado.populate('capitan', 'nombre correo');
    res.status(201).json({
      ok: true,
      equipo: equipoDto(resultado),
      invitacionesEnviadas: usuariosInvitados.length
    });
  } catch (error) {
    if (error.code === 11000) {
      error.estado = 409;
      error.message = 'No se pudo crear el equipo porque el identificador ya existe.';
    }
    enviarError(res, error, 'Error al crear equipo');
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador del equipo no es válido.', 400);
    }

    const equipo = await EquipoPersistido.findById(req.params.id);
    if (!equipo) throw new ErrorSolicitud('No se encontró el equipo.', 404);
    if (String(equipo.capitan) !== String(usuario._id)) {
      throw new ErrorSolicitud('Solo el capitán puede eliminar este equipo.', 403);
    }

    const sesion = await mongoose.startSession();
    try {
      await sesion.withTransaction(async () => {
        const participaEnTorneo = await TorneoPersistido.exists({
          $or: [
            { equipos: equipo._id },
            { 'rondas.partidas.equipos': equipo._id }
          ]
        }).session(sesion);
        if (participaEnTorneo) {
          throw new ErrorSolicitud(
            'No se puede eliminar un equipo inscrito en un torneo; así se conserva el historial de la competencia.',
            409
          );
        }

        await NotificacionUsuario.deleteMany({ equipo: equipo._id }, { session: sesion });
        const eliminacion = await EquipoPersistido.deleteOne(
          { _id: equipo._id, capitan: usuario._id },
          { session: sesion }
        );
        if (eliminacion.deletedCount !== 1) {
          throw new ErrorSolicitud('El equipo cambió mientras se intentaba eliminarlo.', 409);
        }
      });
    } finally {
      await sesion.endSession();
    }
    res.json({ ok: true, equipoId: String(equipo._id) });
  } catch (error) {
    enviarError(res, error, 'Error al eliminar equipo');
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador del equipo no es válido.', 400);
    }
    const cambios = req.body || {};
    const actualizarNombre = Object.prototype.hasOwnProperty.call(cambios, 'nombre');
    const actualizarJuego = Object.prototype.hasOwnProperty.call(cambios, 'juego');
    if (!actualizarNombre && !actualizarJuego) {
      throw new ErrorSolicitud('Indica el nombre o el juego que deseas actualizar.', 400);
    }
    if (actualizarNombre) {
      validarNombre(cambios.nombre, 'El nombre del equipo');
      if (cambios.nombre.trim().length > 40) {
        throw new ErrorSolicitud('El nombre del equipo no puede exceder 40 caracteres.', 400);
      }
    }
    if (actualizarJuego
      && (typeof cambios.juego !== 'string' || !cambios.juego.trim() || cambios.juego.trim().length > 60)) {
      throw new ErrorSolicitud('Indica un juego válido de hasta 60 caracteres.', 400);
    }

    const documento = await EquipoPersistido.findById(req.params.id).populate('capitan');
    if (!documento) throw new ErrorSolicitud('No se encontró el equipo.', 404);
    if (String(documento.capitan._id) !== String(usuario._id)) {
      throw new ErrorSolicitud('Solo el capitán puede editar este equipo.', 403);
    }

    const identidadCambiada = (actualizarNombre && cambios.nombre.trim() !== documento.nombre)
      || (actualizarJuego && cambios.juego.trim() !== documento.juego);
    if (identidadCambiada) {
      const participaEnTorneo = await TorneoPersistido.exists({
        estado: { $in: ['ACTIVO', 'EN_CURSO'] },
        $or: [
          { equipos: documento._id },
          { 'rondas.partidas.equipos': documento._id }
        ]
      });
      if (participaEnTorneo) {
        throw new ErrorSolicitud(
          'El nombre y el juego no se pueden cambiar mientras el equipo esté inscrito en un torneo.',
          409
        );
      }
    }

    const equipo = ejecutarReglasDominio(() => crearEquipoDominio(documento));
    if (actualizarNombre) {
      equipo.nombre = cambios.nombre.trim();
      documento.nombre = equipo.nombre;
    }
    if (actualizarJuego) documento.juego = cambios.juego.trim();
    await documento.save();
    const resultado = await documento.populate('capitan', 'nombre correo');
    res.json({ ok: true, equipo: equipoDto(resultado) });
  } catch (error) {
    enviarError(res, error, 'Error al actualizar equipo');
  }
});

router.post('/:id/integrantes', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador del equipo no es válido.', 400);
    }
    const documento = await EquipoPersistido.findById(req.params.id).populate('capitan');
    if (!documento) throw new ErrorSolicitud('No se encontró el equipo.', 404);
    if (String(documento.capitan._id) !== String(usuario._id)) {
      throw new ErrorSolicitud('Solo el capitán puede editar este equipo.', 403);
    }
    const { correo } = req.body || {};
    if (typeof correo !== 'string' || !correoValido.test(correo.trim())) {
      throw new ErrorSolicitud('Indica el correo de una cuenta registrada.', 400);
    }

    const correoNormalizado = correo.trim().toLowerCase();
    const invitado = await UsuarioPersistido.findOne({ correo: correoNormalizado });
    if (!invitado) {
      throw new ErrorSolicitud('No existe una cuenta registrada con ese correo.', 404);
    }
    if (invitado.rol === 'ADMINISTRADOR') {
      throw new ErrorSolicitud('No se puede invitar a una cuenta de Administrador al roster.', 403);
    }
    if (String(invitado._id) === String(usuario._id)
      || documento.integrantes.some((integrante) => integrante.correo === correoNormalizado)) {
      throw new ErrorSolicitud('Esta cuenta ya pertenece al equipo.', 409);
    }

    const tamanoMaximo = documento.tamanoEquipo || 9;
    const invitacionesPendientes = await NotificacionUsuario.countDocuments({
      equipo: documento._id,
      tipo: 'INVITACION_EQUIPO',
      estado: 'PENDIENTE'
    });
    if (documento.integrantes.length + 1 + invitacionesPendientes >= tamanoMaximo) {
      throw new ErrorSolicitud(`El equipo ya cubrió sus ${tamanoMaximo} lugares, contando invitaciones pendientes.`, 409);
    }
    const invitacionExistente = await NotificacionUsuario.exists({
      equipo: documento._id,
      destinatario: invitado._id,
      tipo: 'INVITACION_EQUIPO',
      estado: 'PENDIENTE'
    });
    if (invitacionExistente) {
      throw new ErrorSolicitud('Ya existe una invitación pendiente para esta cuenta.', 409);
    }

    const invitacion = await NotificacionUsuario.create({
      destinatario: invitado._id,
      emisor: usuario._id,
      tipo: 'INVITACION_EQUIPO',
      titulo: 'Team invitation',
      contenido: `${usuario.nombre} invited you to join ${documento.nombre}.`,
      equipo: documento._id,
      estado: 'PENDIENTE'
    });
    res.status(202).json({ ok: true, invitacionId: String(invitacion._id) });
  } catch (error) {
    enviarError(res, error, 'Error al agregar integrante');
  }
});

router.delete('/:id/integrantes/:integranteId', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.integranteId)) {
      throw new ErrorSolicitud('El identificador del equipo o integrante no es válido.', 400);
    }
    const documento = await EquipoPersistido.findById(req.params.id).populate('capitan');
    if (!documento) throw new ErrorSolicitud('No se encontró el equipo.', 404);
    if (String(documento.capitan._id) !== String(usuario._id)) {
      throw new ErrorSolicitud('Solo el capitán puede editar este equipo.', 403);
    }

    const equipo = ejecutarReglasDominio(() => crearEquipoDominio(documento));
    const existe = equipo.integrantes.some((integrante) => integrante.id === req.params.integranteId);
    if (!existe) throw new ErrorSolicitud('No se encontró el integrante en este equipo.', 404);

    const torneosInscritos = await TorneoPersistido.find({
      estado: { $in: ['ACTIVO', 'EN_CURSO'] },
      $or: [
        { equipos: documento._id },
        { 'rondas.partidas.equipos': documento._id }
      ]
    }).select('nombre tamanoMinimoEquipo');
    const tamanoDespuesDeBaja = documento.integrantes.length;
    const minimoDelTorneo = Math.max(
      4,
      ...torneosInscritos.map((torneo) => torneo.tamanoMinimoEquipo || 4)
    );
    if (tamanoDespuesDeBaja < minimoDelTorneo) {
      throw new ErrorSolicitud(
        `Este equipo está inscrito en un torneo que requiere al menos ${minimoDelTorneo} jugadores, incluyendo al capitán.`,
        409
      );
    }

    documento.integrantes.pull({ _id: req.params.integranteId });
    await documento.save();
    const resultado = await documento.populate('capitan', 'nombre correo');
    res.json({ ok: true, equipo: equipoDto(resultado) });
  } catch (error) {
    enviarError(res, error, 'Error al quitar integrante');
  }
});

module.exports = router;

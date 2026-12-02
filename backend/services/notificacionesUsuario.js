const Usuario = require('../persistence/Usuario');
const NotificacionUsuario = require('../persistence/NotificacionUsuario');

async function notificarTorneoAUsuarios(torneo, usuarios, tipo, titulo, contenido) {
  const destinatarios = [...new Set(usuarios.map((usuario) => String(usuario._id)))];
  if (!destinatarios.length) return [];

  return NotificacionUsuario.insertMany(destinatarios.map((destinatario) => ({
    destinatario,
    tipo,
    titulo,
    contenido,
    torneo: torneo._id,
    estado: 'INFORMATIVA'
  })));
}

async function notificarAperturaTorneo(torneo) {
  const capitanes = await Usuario.find({ rol: 'CAPITAN' }).select('_id');
  return notificarTorneoAUsuarios(
    torneo,
    capitanes,
    'TORNEO_ABIERTO',
    'Tournament registration is open',
    `${torneo.nombre} is accepting teams. Minimum roster: ${torneo.tamanoMinimoEquipo} players, including the captain.`
  );
}

async function notificarParticipantesTorneo(torneo, tipo, titulo, contenido) {
  await torneo.populate({ path: 'equipos', populate: { path: 'capitan', select: '_id rol' } });
  const capitanes = torneo.equipos
    .map((equipo) => equipo.capitan)
    .filter((capitan) => capitan && capitan.rol === 'CAPITAN');
  return notificarTorneoAUsuarios(torneo, capitanes, tipo, titulo, contenido);
}

function notificacionUsuarioDto(notificacion) {
  return {
    id: String(notificacion._id),
    tipo: notificacion.tipo,
    titulo: notificacion.titulo,
    contenido: notificacion.contenido,
    estado: notificacion.estado,
    leida: notificacion.leida,
    equipo: notificacion.equipo
      ? { id: String(notificacion.equipo._id), nombre: notificacion.equipo.nombre }
      : null,
    torneo: notificacion.torneo
      ? { id: String(notificacion.torneo._id), nombre: notificacion.torneo.nombre }
      : null,
    creadaEn: notificacion.createdAt
  };
}

module.exports = {
  notificarAperturaTorneo,
  notificarParticipantesTorneo,
  notificacionUsuarioDto
};

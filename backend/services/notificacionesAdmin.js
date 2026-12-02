const Bitacora = require('../models/Bitacora');
const Notificacion = require('../models/Notificacion');
const NotificadorDiscord = require('./NotificadorDiscord');
const BitacoraAdminPersistida = require('../persistence/BitacoraAdmin');
const NotificacionPersistida = require('../persistence/Notificacion');

const tiposEventoPartida = new Set([
  'PARTIDA_INICIADA',
  'PARTIDA_FINALIZADA',
  'PARTIDA_GANADOR',
  'TORNEO_CAMPEON'
]);

function crearNotificadorDiscord() {
  const webhook = {
    async send(mensaje) {
      const url = process.env.DISCORD_WEBHOOK_URL;
      if (!url) throw new Error('DISCORD_WEBHOOK_URL no está configurada.');
      if (typeof globalThis.fetch !== 'function') {
        throw new Error('Este runtime no tiene fetch para enviar notificaciones.');
      }

      const destinatarios = mensaje.destinatarios.length
        ? ` Teams: ${mensaje.destinatarios.join(', ')}.`
        : '';
      const content = tiposEventoPartida.has(mensaje.tipo)
        ? mensaje.contenido
        : `${mensaje.tipo}: ${mensaje.contenido}${destinatarios}`;
      let respuesta;
      try {
        respuesta = await globalThis.fetch(url, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ content })
        });
      } catch (error) {
        throw new Error('No fue posible contactar el webhook de Discord.');
      }
      if (!respuesta.ok) {
        throw new Error(`Discord respondió con HTTP ${respuesta.status}.`);
      }
      return `HTTP ${respuesta.status}`;
    }
  };
  return new NotificadorDiscord(webhook);
}

async function registrarBitacora(tipo, datos, administradorId) {
  const bitacora = new Bitacora();
  bitacora.registrar(tipo, datos);
  const [registro] = bitacora.consultar();
  return BitacoraAdminPersistida.create({
    administrador: administradorId || null,
    tipo: registro.tipo,
    datos,
    fecha: registro.fecha
  });
}

async function entregarNotificacion(documento, notificador = crearNotificadorDiscord()) {
  const notificacion = new Notificacion(
    notificador,
    documento.destinatarios,
    documento.tipo,
    documento.contenido
  );
  notificacion.intentos = documento.intentos || 0;
  notificacion.fallos = (documento.fallos || []).map((fallo) => ({
    fecha: fallo.fecha,
    mensaje: fallo.mensaje
  }));
  const fallosPrevios = notificacion.fallos.length;
  let respuesta = null;

  try {
    const resultado = notificacion.intentos
      ? notificacion.reintentarEnvio()
      : notificacion.enviarWebhook();
    respuesta = await Promise.resolve(resultado);
    notificacion.estado = 'ENVIADA';
  } catch (error) {
    if (notificacion.fallos.length === fallosPrevios) {
      notificacion.estado = 'FALLIDA';
      notificacion.fallos.push({ fecha: new Date(), mensaje: error.message });
    }
    notificacion.estado = 'FALLIDA';
    respuesta = error.message;
  }

  documento.estado = notificacion.estado;
  documento.intentos = notificacion.intentos;
  documento.fallos = notificacion.fallos;
  documento.ultimaRespuesta = respuesta;
  await documento.save();
  return documento;
}

async function notificarPartidaProgramada({ torneo, partida, administradorId }) {
  const equipos = partida.equipos.map((equipo) => equipo.nombre);
  const fecha = new Date(partida.fechaProgramada).toLocaleString('es-MX');
  const contenido = `Tournament ${torneo.nombre}, match ${partida.id}: ${equipos.join(' vs ')}. Scheduled for ${fecha}.`;
  const documento = await NotificacionPersistida.create({
    partidaId: partida.id,
    torneo: torneo._id,
    destinatarios: equipos,
    tipo: 'PARTIDA_PROGRAMADA',
    contenido,
    solicitadaPor: administradorId || null
  });
  const resultado = await entregarNotificacion(documento);
  await registrarBitacora(
    `NOTIFICACION_${resultado.estado}`,
    {
      partidaId: partida.id,
      notificacionId: String(resultado._id),
      intentos: resultado.intentos,
      fallos: resultado.fallos.length
    },
    administradorId
  );
  return resultado;
}

async function notificarEventoPartida({ torneo, partida, tipo, contenido }) {
  const filtro = { torneo: torneo._id, partidaId: partida.id, claveEvento: tipo };
  let documento = await NotificacionPersistida.findOne(filtro);
  if (documento) return documento;

  try {
    documento = await NotificacionPersistida.create({
      ...filtro,
      destinatarios: [],
      tipo,
      contenido
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    documento = await NotificacionPersistida.findOne(filtro);
    if (!documento) throw error;
    return documento;
  }

  const resultado = await entregarNotificacion(documento);
  await registrarBitacora(
    `NOTIFICACION_${tipo}_${resultado.estado}`,
    {
      partidaId: partida.id,
      notificacionId: String(resultado._id),
      intentos: resultado.intentos,
      fallos: resultado.fallos.length
    }
  );
  return resultado;
}

function notificacionDto(documento) {
  return {
    id: String(documento._id),
    partidaId: documento.partidaId,
    torneo: documento.torneo && documento.torneo.nombre
      ? { id: String(documento.torneo._id), nombre: documento.torneo.nombre }
      : documento.torneo
        ? { id: String(documento.torneo), nombre: '' }
        : null,
    destinatarios: documento.destinatarios,
    tipo: documento.tipo,
    contenido: documento.contenido,
    estado: documento.estado,
    intentos: documento.intentos,
    fallos: documento.fallos,
    ultimaRespuesta: documento.ultimaRespuesta,
    creadoEn: documento.createdAt,
    actualizadoEn: documento.updatedAt
  };
}

module.exports = {
  crearNotificadorDiscord,
  entregarNotificacion,
  notificarPartidaProgramada,
  notificarEventoPartida,
  notificacionDto,
  registrarBitacora
};

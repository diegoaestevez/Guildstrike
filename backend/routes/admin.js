const express = require('express');
const mongoose = require('mongoose');
const Administrador = require('../models/Administrador');
const { TAMANO_MAXIMO_EVIDENCIA_BYTES } = require('../config/limitesEvidencia');
const ConfiguracionAdmin = require('../persistence/ConfiguracionAdmin');
const BitacoraAdmin = require('../persistence/BitacoraAdmin');
const NotificacionPersistida = require('../persistence/Notificacion');
const {
  ErrorSolicitud,
  obtenerUsuario,
  enviarError
} = require('../services/solicitudUsuario');
const {
  entregarNotificacion,
  notificacionDto,
  registrarBitacora
} = require('../services/notificacionesAdmin');

const router = express.Router();
const CLAVE_CONFIGURACION = 'principal';
const FORMATOS_PERMITIDOS = ['image/png', 'image/jpeg'];

function administradorDominio(usuario) {
  return new Administrador(String(usuario._id), usuario.nombre, usuario.correo);
}

async function cargarConfiguracion(usuario) {
  const administrador = administradorDominio(usuario);
  return ConfiguracionAdmin.findOneAndUpdate(
    { clave: CLAVE_CONFIGURACION },
    {
      $setOnInsert: {
        clave: CLAVE_CONFIGURACION,
        ...administrador.configuracion
      }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

function configuracionDto(configuracion) {
  return {
    limiteEvidenciaMinutos: configuracion.limiteEvidenciaMinutos,
    tamanoMaximoEvidenciaBytes: configuracion.tamanoMaximoEvidenciaBytes,
    formatosEvidencia: configuracion.formatosEvidencia,
    actualizadoEn: configuracion.updatedAt
  };
}

function validarCambios(body) {
  const cambios = {};
  const datos = body && body.configuracion ? body.configuracion : body;
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw new ErrorSolicitud('Envía los campos de configuración que deseas actualizar.', 400);
  }

  if (Object.prototype.hasOwnProperty.call(datos, 'limiteEvidenciaMinutos')) {
    const valor = datos.limiteEvidenciaMinutos;
    if (!Number.isInteger(valor) || valor < 1 || valor > 1440) {
      throw new ErrorSolicitud('El límite de evidencia debe ser un entero entre 1 y 1440 minutos.', 400);
    }
    cambios.limiteEvidenciaMinutos = valor;
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'tamanoMaximoEvidenciaBytes')) {
    const valor = datos.tamanoMaximoEvidenciaBytes;
    if (!Number.isInteger(valor) || valor < 1 || valor > TAMANO_MAXIMO_EVIDENCIA_BYTES) {
      throw new ErrorSolicitud('El tamaño máximo debe ser un entero entre 1 byte y 5 MB.', 400);
    }
    cambios.tamanoMaximoEvidenciaBytes = valor;
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'formatosEvidencia')) {
    const formatos = datos.formatosEvidencia;
    if (!Array.isArray(formatos) || !formatos.length
      || formatos.some((formato) => !FORMATOS_PERMITIDOS.includes(formato))
      || new Set(formatos).size !== formatos.length) {
      throw new ErrorSolicitud('Los formatos permitidos son image/png y image/jpeg; selecciona al menos uno.', 400);
    }
    cambios.formatosEvidencia = formatos;
  }
  if (!Object.keys(cambios).length) {
    throw new ErrorSolicitud('No se recibieron cambios de configuración válidos.', 400);
  }
  return cambios;
}

function registroBitacoraDto(registro) {
  return {
    id: String(registro._id),
    administrador: registro.administrador
      ? {
        id: String(registro.administrador._id),
        nombre: registro.administrador.nombre,
        correo: registro.administrador.correo
      }
      : null,
    tipo: registro.tipo,
    datos: registro.datos,
    fecha: registro.fecha
  };
}

router.get('/configuracion', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['ADMINISTRADOR']);
    const configuracion = await cargarConfiguracion(usuario);
    res.json({ ok: true, configuracion: configuracionDto(configuracion) });
  } catch (error) {
    enviarError(res, error, 'Error al consultar configuración');
  }
});

router.put('/configuracion', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['ADMINISTRADOR']);
    const cambios = validarCambios(req.body);
    const configuracionActual = await cargarConfiguracion(usuario);
    const administrador = administradorDominio(usuario);
    Object.assign(administrador.configuracion, {
      limiteEvidenciaMinutos: configuracionActual.limiteEvidenciaMinutos,
      tamanoMaximoEvidenciaBytes: configuracionActual.tamanoMaximoEvidenciaBytes,
      formatosEvidencia: [...configuracionActual.formatosEvidencia]
    });
    administrador.actualizarConfiguracion(cambios);

    const actualizado = await ConfiguracionAdmin.findOneAndUpdate(
      { clave: CLAVE_CONFIGURACION },
      {
        $set: {
          ...administrador.configuracion,
          actualizadoPor: usuario._id
        }
      },
      { new: true, runValidators: true }
    );
    const [evento] = administrador.consultarBitacora();
    await registrarBitacora(
      evento.tipo,
      { cambios, configuracion: administrador.configuracion },
      usuario._id
    );
    res.json({ ok: true, configuracion: configuracionDto(actualizado) });
  } catch (error) {
    enviarError(res, error, 'Error al actualizar configuración');
  }
});

router.get('/bitacora', async (req, res) => {
  try {
    await obtenerUsuario(req, ['ADMINISTRADOR']);
    const registros = await BitacoraAdmin.find()
      .populate('administrador', 'nombre correo')
      .sort({ fecha: -1 })
      .limit(200);
    res.json({ ok: true, registros: registros.map(registroBitacoraDto) });
  } catch (error) {
    enviarError(res, error, 'Error al consultar bitácora administrativa');
  }
});

router.get('/notificaciones', async (req, res) => {
  try {
    await obtenerUsuario(req, ['ADMINISTRADOR']);
    const filtro = {};
    if (req.query.partidaId) filtro.partidaId = String(req.query.partidaId);
    const notificaciones = await NotificacionPersistida.find(filtro)
      .populate('torneo', 'nombre')
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ ok: true, notificaciones: notificaciones.map(notificacionDto) });
  } catch (error) {
    enviarError(res, error, 'Error al consultar notificaciones');
  }
});

router.post('/notificaciones/:id/reintentar', async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req, ['ADMINISTRADOR']);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new ErrorSolicitud('El identificador de notificación no es válido.', 400);
    }
    const notificacion = await NotificacionPersistida.findById(req.params.id);
    if (!notificacion) throw new ErrorSolicitud('No se encontró la notificación.', 404);
    if (notificacion.estado === 'ENVIADA') {
      throw new ErrorSolicitud('La notificación ya fue enviada correctamente.', 409);
    }
    const resultado = await entregarNotificacion(notificacion);
    await registrarBitacora(
      `NOTIFICACION_REINTENTADA_${resultado.estado}`,
      {
        notificacionId: String(resultado._id),
        partidaId: resultado.partidaId,
        intentos: resultado.intentos,
        fallos: resultado.fallos.length
      },
      usuario._id
    );
    res.json({ ok: true, notificacion: notificacionDto(resultado) });
  } catch (error) {
    enviarError(res, error, 'Error al reintentar notificación');
  }
});

module.exports = router;

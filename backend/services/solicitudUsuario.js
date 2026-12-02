const mongoose = require('mongoose');
const Usuario = require('../persistence/Usuario');

class ErrorSolicitud extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.estado = estado;
  }
}

async function obtenerUsuario(req, rolesPermitidos) {
  const id = (req.body && req.body.usuarioId) || req.query.usuarioId;
  if (!mongoose.isValidObjectId(id)) {
    throw new ErrorSolicitud('Inicia sesión para realizar esta acción.', 401);
  }

  const usuario = await Usuario.findById(id);
  if (!usuario) {
    throw new ErrorSolicitud('El usuario de la sesión no existe.', 401);
  }
  if (rolesPermitidos && !rolesPermitidos.includes(usuario.rol)) {
    throw new ErrorSolicitud('Tu rol no tiene permiso para realizar esta acción.', 403);
  }
  return usuario;
}

function ejecutarReglasDominio(accion) {
  try {
    return accion();
  } catch (error) {
    if (error.constructor === Error) {
      throw new ErrorSolicitud(error.message, 400);
    }
    throw error;
  }
}

function enviarError(res, error, contexto) {
  const estado = error.estado
    || (['ValidationError', 'CastError'].includes(error.name) ? 400 : 500);
  if (estado >= 500) {
    console.error(`${contexto}:`, error);
  }
  res.status(estado).json({
    ok: false,
    error: estado >= 500 ? 'Ocurrió un error al procesar la solicitud.' : error.message
  });
}

module.exports = { ErrorSolicitud, obtenerUsuario, ejecutarReglasDominio, enviarError };

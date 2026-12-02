const mongoose = require('mongoose');
const {
  LIMITE_EVIDENCIA_MINUTOS,
  TAMANO_MAXIMO_EVIDENCIA_BYTES,
  FORMATOS_EVIDENCIA
} = require('../config/limitesEvidencia');

const ConfiguracionAdminSchema = new mongoose.Schema(
  {
    clave: { type: String, required: true, unique: true, default: 'principal' },
    limiteEvidenciaMinutos: { type: Number, required: true, default: LIMITE_EVIDENCIA_MINUTOS },
    tamanoMaximoEvidenciaBytes: { type: Number, required: true, default: TAMANO_MAXIMO_EVIDENCIA_BYTES },
    formatosEvidencia: { type: [String], required: true, default: () => [...FORMATOS_EVIDENCIA] },
    actualizadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null }
  },
  { timestamps: true, collection: 'configuracion_admin' }
);

module.exports = mongoose.models.ConfiguracionAdmin
  || mongoose.model('ConfiguracionAdmin', ConfiguracionAdminSchema);

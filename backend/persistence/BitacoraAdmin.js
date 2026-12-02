const mongoose = require('mongoose');

const BitacoraAdminSchema = new mongoose.Schema(
  {
    administrador: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    tipo: { type: String, required: true },
    datos: { type: mongoose.Schema.Types.Mixed, default: {} },
    fecha: { type: Date, required: true, default: Date.now }
  },
  { timestamps: true, collection: 'bitacora_admin' }
);

BitacoraAdminSchema.index({ fecha: -1 });

module.exports = mongoose.models.BitacoraAdmin
  || mongoose.model('BitacoraAdmin', BitacoraAdminSchema);

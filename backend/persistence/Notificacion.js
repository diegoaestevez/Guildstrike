const mongoose = require('mongoose');

const FalloNotificacionSchema = new mongoose.Schema(
  {
    fecha: { type: Date, required: true },
    mensaje: { type: String, required: true }
  },
  { _id: false }
);

const NotificacionPersistidaSchema = new mongoose.Schema(
  {
    partidaId: { type: String, required: true, index: true },
    claveEvento: { type: String, default: null },
    torneo: { type: mongoose.Schema.Types.ObjectId, ref: 'TorneoPersistido', required: true },
    destinatarios: { type: [String], default: [] },
    tipo: { type: String, required: true },
    contenido: { type: String, required: true },
    estado: {
      type: String,
      enum: ['PENDIENTE', 'ENVIADA', 'FALLIDA'],
      default: 'PENDIENTE',
      required: true
    },
    intentos: { type: Number, min: 0, default: 0, required: true },
    fallos: { type: [FalloNotificacionSchema], default: [] },
    solicitadaPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    ultimaRespuesta: { type: String, default: null }
  },
  { timestamps: true, collection: 'notificaciones' }
);

NotificacionPersistidaSchema.index({ createdAt: -1 });
NotificacionPersistidaSchema.index(
  { torneo: 1, partidaId: 1, claveEvento: 1 },
  { unique: true, partialFilterExpression: { claveEvento: { $type: 'string' } } }
);

module.exports = mongoose.models.NotificacionPersistida
  || mongoose.model('NotificacionPersistida', NotificacionPersistidaSchema);

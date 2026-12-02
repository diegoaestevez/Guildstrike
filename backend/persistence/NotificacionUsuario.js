const mongoose = require('mongoose');

const NotificacionUsuarioSchema = new mongoose.Schema(
  {
    destinatario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      required: true
    },
    emisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      default: null
    },
    tipo: {
      type: String,
      required: true,
      enum: [
        'INVITACION_EQUIPO',
        'INVITACION_ACEPTADA',
        'TORNEO_ABIERTO',
        'TORNEO_EQUIPO_INSCRITO',
        'TORNEO_INSCRIPCIONES_CERRADAS'
      ]
    },
    titulo: { type: String, required: true, trim: true },
    contenido: { type: String, required: true, trim: true },
    equipo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EquipoPersistido',
      default: null
    },
    torneo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TorneoPersistido',
      default: null
    },
    estado: {
      type: String,
      enum: ['PENDIENTE', 'ACEPTADA', 'RECHAZADA', 'INFORMATIVA'],
      default: 'INFORMATIVA',
      required: true
    },
    leida: { type: Boolean, default: false, required: true }
  },
  { timestamps: true, collection: 'notificaciones_usuario' }
);

NotificacionUsuarioSchema.index({ destinatario: 1, leida: 1, createdAt: -1 });
NotificacionUsuarioSchema.index({ equipo: 1, tipo: 1, estado: 1 });

module.exports = mongoose.models.NotificacionUsuario
  || mongoose.model('NotificacionUsuario', NotificacionUsuarioSchema);

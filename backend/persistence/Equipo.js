const mongoose = require('mongoose');

const IntegranteSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true, trim: true },
    correo: { type: String, required: true, lowercase: true, trim: true }
  },
  { _id: true }
);

const EquipoSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true, trim: true },
    juego: { type: String, required: true, default: 'Valorant', trim: true },
    capitan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      required: true
    },
    tamanoEquipo: { type: Number, min: 4, max: 9, default: null },
    integrantes: { type: [IntegranteSchema], default: [] }
  },
  { timestamps: true }
);

module.exports = mongoose.models.EquipoPersistido
  || mongoose.model('EquipoPersistido', EquipoSchema, 'equipos');

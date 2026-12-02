const mongoose = require('mongoose');

const UsuarioSchema = new mongoose.Schema(
  {
    nombre: {
      type: String,
      required: true,
      trim: true
    },
    correo: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    passwordHash: {
      type: String,
      required: true
    },
    rol: {
      type: String,
      enum: ['CAPITAN', 'ARBITRO', 'ADMINISTRADOR'],
      default: 'CAPITAN'
    }
  },
  { timestamps: true }
);

module.exports = mongoose.models.Usuario || mongoose.model('Usuario', UsuarioSchema);

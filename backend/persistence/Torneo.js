const mongoose = require('mongoose');

const MarcadorReportadoSchema = new mongoose.Schema(
  {
    capitan: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
    equipo: { type: mongoose.Schema.Types.ObjectId, ref: 'EquipoPersistido', required: true },
    marcadorPropio: { type: Number, required: true, min: 0 },
    marcadorRival: { type: Number, required: true, min: 0 },
    fecha: { type: Date, required: true }
  },
  { _id: false }
);

const EvidenciaSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true },
    tipo: { type: String, required: true },
    tamanoBytes: { type: Number, required: true },
    fechaCarga: { type: Date, required: true },
    contenido: { type: String, required: true }
  },
  { _id: false }
);

const EvidenciaPartidaSchema = new mongoose.Schema(
  {
    equipo: { type: mongoose.Schema.Types.ObjectId, ref: 'EquipoPersistido', required: true },
    evidencia: { type: EvidenciaSchema, required: true }
  },
  { _id: false }
);

const DisputaSchema = new mongoose.Schema(
  {
    estado: { type: String, enum: ['ABIERTO', 'RESUELTO'], required: true, default: 'ABIERTO' },
    motivo: { type: String, required: true },
    solicitante: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
    arbitro: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    equipoGanador: { type: mongoose.Schema.Types.ObjectId, ref: 'EquipoPersistido', default: null },
    fechaCreacion: { type: Date, required: true, default: Date.now },
    fechaResolucion: { type: Date, default: null },
    justificacion: { type: String, default: null }
  },
  { _id: false }
);

const EventoPartidaSchema = new mongoose.Schema(
  {
    tipo: { type: String, required: true },
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    usuarioNombre: { type: String, default: null },
    usuarioRol: { type: String, default: null },
    descripcion: { type: String, required: true },
    fecha: { type: Date, required: true }
  },
  { _id: false }
);

const PartidaSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    equipos: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EquipoPersistido',
      required: true
    }],
    nombresEquipos: { type: [String], default: [] },
    fechaProgramada: { type: Date, required: true },
    fechaFin: { type: Date, default: null },
    limiteEvidenciaMinutos: { type: Number, min: 1, default: null },
    estado: {
      type: String,
      required: true,
      enum: ['PROGRAMADA', 'EN_CURSO', 'CONGELADA', 'FINALIZADA', 'AUDITADA'],
      default: 'PROGRAMADA'
    },
    marcadoresReportados: { type: [MarcadorReportadoSchema], default: [] },
    evidencias: { type: [EvidenciaPartidaSchema], default: [] },
    disputa: { type: DisputaSchema, default: null },
    ganador: { type: mongoose.Schema.Types.ObjectId, ref: 'EquipoPersistido', default: null },
    eventos: { type: [EventoPartidaSchema], default: [] }
  },
  { _id: false }
);

const RondaSchema = new mongoose.Schema(
  {
    numero: { type: Number, required: true },
    partidas: { type: [PartidaSchema], default: [] },
    paseAutomatico: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EquipoPersistido',
      default: null
    }
  },
  { _id: false }
);

const TorneoSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true, trim: true },
    juego: { type: String, required: true, trim: true, maxlength: 60, default: 'Valorant' },
    tamanoMinimoEquipo: { type: Number, required: true, min: 4, max: 9, default: 4 },
    formato: { type: String, required: true, enum: ['ELIMINACION_SIMPLE'], default: 'ELIMINACION_SIMPLE' },
    estado: { type: String, required: true, enum: ['ACTIVO', 'EN_CURSO', 'FINALIZADO'], default: 'ACTIVO' },
    creadoPor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      required: true
    },
    arbitroAsignado: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      default: null
    },
    arbitroHistorico: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      default: null
    },
    campeon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EquipoPersistido',
      default: null
    },
    campeonNombre: { type: String, default: null },
    finalizadoEn: { type: Date, default: null },
    equipos: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EquipoPersistido'
    }],
    equiposHistoricos: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EquipoPersistido'
    }],
    rosterRevision: { type: Number, default: 0 },
    rondas: { type: [RondaSchema], default: [] }
  },
  { timestamps: true }
);

TorneoSchema.index(
  { arbitroAsignado: 1 },
  { unique: true, partialFilterExpression: { arbitroAsignado: { $type: 'objectId' } } }
);

module.exports = mongoose.models.TorneoPersistido
  || mongoose.model('TorneoPersistido', TorneoSchema, 'torneos');

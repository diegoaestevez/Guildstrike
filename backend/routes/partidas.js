const express = require('express');
const Arbitro = require('../models/Arbitro');
const Evidencia = require('../models/Evidencia');
const EventoPartida = require('../models/EventoPartida');
const EquipoPersistido = require('../persistence/Equipo');
const TorneoPersistido = require('../persistence/Torneo');
const ConfiguracionAdmin = require('../persistence/ConfiguracionAdmin');
const {
  FORMATOS_EVIDENCIA,
  TAMANO_MAXIMO_EVIDENCIA_BYTES,
  LIMITE_EVIDENCIA_MINUTOS
} = require('../config/limitesEvidencia');
const {
  ErrorSolicitud,
  obtenerUsuario,
  ejecutarReglasDominio,
  enviarError
} = require('../services/solicitudUsuario');
const { crearPartidaDominio, persistirPartidaDominio } = require('../services/partidaPersistencia');

const router = express.Router();
const populatePartidas = [
  { path: 'rondas.partidas.equipos', populate: { path: 'capitan', select: 'nombre correo rol' } },
  { path: 'rondas.partidas.marcadoresReportados.capitan', select: 'nombre correo rol' },
  { path: 'rondas.partidas.marcadoresReportados.equipo', select: 'nombre' },
  { path: 'rondas.partidas.evidencias.equipo', select: 'nombre' },
  { path: 'rondas.partidas.disputa.solicitante', select: 'nombre correo rol' },
  { path: 'rondas.partidas.disputa.arbitro', select: 'nombre correo rol' },
  { path: 'rondas.partidas.disputa.equipoGanador', select: 'nombre' },
  { path: 'rondas.partidas.ganador', select: 'nombre' },
  { path: 'rondas.partidas.eventos.usuario', select: 'nombre rol' }
];

function idDe(valor) {
  if (!valor) return null;
  return String(valor._id || valor);
}

function usuarioDto(usuario) {
  if (!usuario) return null;
  return {
    id: idDe(usuario),
    nombre: usuario.nombre || '',
    rol: usuario.rol || ''
  };
}

function partidaDto(torneo, ronda, partida) {
  return {
    id: partida.id,
    torneo: { id: idDe(torneo), nombre: torneo.nombre },
    ronda: ronda.numero,
    equipos: (partida.equipos || []).map((equipo) => ({
      id: idDe(equipo),
      nombre: equipo.nombre || '',
      capitan: usuarioDto(equipo.capitan)
    })),
    fechaProgramada: partida.fechaProgramada,
    fechaFin: partida.fechaFin,
    estado: partida.estado,
    marcadoresReportados: (partida.marcadoresReportados || []).map((reporte) => ({
      capitan: usuarioDto(reporte.capitan),
      equipo: {
        id: idDe(reporte.equipo),
        nombre: reporte.equipo && reporte.equipo.nombre ? reporte.equipo.nombre : ''
      },
      marcadorPropio: reporte.marcadorPropio,
      marcadorRival: reporte.marcadorRival,
      fecha: reporte.fecha
    })),
    evidencias: (partida.evidencias || []).map((registro) => ({
      equipo: {
        id: idDe(registro.equipo),
        nombre: registro.equipo && registro.equipo.nombre ? registro.equipo.nombre : ''
      },
      nombre: registro.evidencia.nombre,
      tipo: registro.evidencia.tipo,
      tamanoBytes: registro.evidencia.tamanoBytes,
      fechaCarga: registro.evidencia.fechaCarga
    })),
    disputa: partida.disputa
      ? {
        estado: partida.disputa.estado,
        motivo: partida.disputa.motivo,
        solicitante: usuarioDto(partida.disputa.solicitante),
        arbitro: usuarioDto(partida.disputa.arbitro),
        equipoGanador: partida.disputa.equipoGanador
          ? { id: idDe(partida.disputa.equipoGanador), nombre: partida.disputa.equipoGanador.nombre }
          : null,
        fechaCreacion: partida.disputa.fechaCreacion,
        fechaResolucion: partida.disputa.fechaResolucion,
        justificacion: partida.disputa.justificacion
      }
      : null,
    ganador: partida.ganador
      ? { id: idDe(partida.ganador), nombre: partida.ganador.nombre }
      : null,
    eventos: (partida.eventos || []).map((evento) => ({
      tipo: evento.tipo,
      usuario: evento.usuario
        ? {
          id: idDe(evento.usuario),
          nombre: evento.usuarioNombre || evento.usuario.nombre || '',
          rol: evento.usuarioRol || evento.usuario.rol || ''
        }
        : null,
      descripcion: evento.descripcion,
      fecha: evento.fecha
    }))
  };
}

async function cargarPartida(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 80) {
    throw new ErrorSolicitud('El identificador de la partida no es válido.', 400);
  }
  const torneo = await TorneoPersistido.findOne({ 'rondas.partidas.id': id }).populate(populatePartidas);
  if (!torneo) throw new ErrorSolicitud('No se encontró la partida.', 404);
  for (const ronda of torneo.rondas) {
    const partida = ronda.partidas.find((fixture) => fixture.id === id);
    if (partida) return { torneo, ronda, documento: partida };
  }
  throw new ErrorSolicitud('No se encontró la partida.', 404);
}

async function obtenerCapitanParticipante(usuario, documento, partida) {
  const equiposPartida = documento.equipos.map(idDe);
  const equipoDocumento = await EquipoPersistido.findOne({
    _id: { $in: equiposPartida },
    capitan: usuario._id
  });
  if (!equipoDocumento) {
    throw new ErrorSolicitud('Crea un equipo antes de operar una partida.', 403);
  }
  const equipoPartida = documento.equipos.find((equipo) => idDe(equipo) === idDe(equipoDocumento));
  if (!equipoPartida) {
    throw new ErrorSolicitud('Solo el capitán de un equipo participante puede realizar esta acción.', 403);
  }
  return partida.equipos.find((equipo) => equipo.id === idDe(equipoPartida)).capitan;
}

async function obtenerConfiguracionEvidencia() {
  const configuracion = await ConfiguracionAdmin.findOne({ clave: 'principal' });
  return {
    formatosEvidencia: configuracion ? configuracion.formatosEvidencia : FORMATOS_EVIDENCIA,
    tamanoMaximoEvidenciaBytes: configuracion
      ? configuracion.tamanoMaximoEvidenciaBytes
      : TAMANO_MAXIMO_EVIDENCIA_BYTES,
    limiteEvidenciaMinutos: configuracion
      ? configuracion.limiteEvidenciaMinutos
      : LIMITE_EVIDENCIA_MINUTOS
  };
}

async function modificarPartida(req, res, contexto, accion) {
  try {
    const { torneo, ronda, documento } = await cargarPartida(req.params.id);
    const partida = ejecutarReglasDominio(() => crearPartidaDominio(documento));
    const resultado = await accion({ torneo, ronda, documento, partida });
    persistirPartidaDominio(documento, partida);
    await torneo.save();
    await torneo.populate(populatePartidas);
    const partidaActualizada = torneo.rondas
      .find((item) => item.numero === ronda.numero)
      .partidas.find((item) => item.id === documento.id);
    res.json({
      ok: true,
      ...(resultado || {}),
      partida: partidaDto(torneo, ronda, partidaActualizada)
    });
  } catch (error) {
    enviarError(res, error, contexto);
  }
}

router.get('/', async (req, res) => {
  try {
    const torneos = await TorneoPersistido.find({ 'rondas.partidas.0': { $exists: true } })
      .populate(populatePartidas)
      .sort({ createdAt: -1 });
    let equipoIds = null;
    if (req.query.usuarioId) {
      const usuario = await obtenerUsuario(req, null);
      if (usuario.rol === 'CAPITAN') {
        const equipos = await EquipoPersistido.find({ capitan: usuario._id }).select('_id');
        equipoIds = new Set(equipos.map((equipo) => String(equipo._id)));
      }
    }

    const historial = req.query.historial === 'true';
    const partidas = [];
    torneos.forEach((torneo) => {
      torneo.rondas.forEach((ronda) => {
        ronda.partidas.forEach((partida) => {
          if (historial && !['FINALIZADA', 'AUDITADA'].includes(partida.estado)) return;
          if (equipoIds && !partida.equipos.some((equipo) => equipoIds.has(idDe(equipo)))) return;
          partidas.push(partidaDto(torneo, ronda, partida));
        });
      });
    });
    res.json({ ok: true, partidas });
  } catch (error) {
    enviarError(res, error, 'Error al consultar partidas');
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { torneo, ronda, documento } = await cargarPartida(req.params.id);
    res.json({ ok: true, partida: partidaDto(torneo, ronda, documento) });
  } catch (error) {
    enviarError(res, error, 'Error al consultar partida');
  }
});

router.post('/:id/iniciar', async (req, res) => {
  await modificarPartida(req, res, 'Error al iniciar partida', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    await obtenerCapitanParticipante(usuario, documento, partida);
    ejecutarReglasDominio(() => partida.iniciar());
  });
});

router.post('/:id/finalizar', async (req, res) => {
  await modificarPartida(req, res, 'Error al finalizar partida', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const capitan = await obtenerCapitanParticipante(usuario, documento, partida);
    ejecutarReglasDominio(() => partida.finalizarJuego());
    partida.eventos.push(new EventoPartida(
      'PARTIDA_FINALIZADA',
      capitan,
      'La partida finalizó'
    ));
  });
});

router.post('/:id/evidencias', async (req, res) => {
  await modificarPartida(req, res, 'Error al registrar evidencia', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const capitanDocumento = await obtenerCapitanParticipante(usuario, documento, partida);
    const { nombre, tipo, tamanoBytes, contenido } = req.body || {};
    if (typeof contenido !== 'string' || !contenido || contenido.length > Math.ceil(TAMANO_MAXIMO_EVIDENCIA_BYTES * 4 / 3) + 4) {
      throw new ErrorSolicitud('Selecciona una evidencia válida de hasta 5 MB.', 400);
    }
    const datos = Buffer.from(contenido, 'base64');
    if (datos.toString('base64') !== contenido || datos.length !== tamanoBytes) {
      throw new ErrorSolicitud('El contenido de la evidencia está incompleto o no coincide con su tamaño.', 400);
    }
    const evidencia = ejecutarReglasDominio(() => new Evidencia({
      nombre,
      tipo,
      tamanoBytes: datos.length,
      fechaCarga: new Date(),
      contenido
    }));
    const reglas = await obtenerConfiguracionEvidencia();
    ejecutarReglasDominio(() => partida.agregarEvidencia(
      capitanDocumento,
      { equipo: capitanDocumento.equipo, evidencia },
      reglas
    ));
  });
});

router.post('/:id/resultado', async (req, res) => {
  await modificarPartida(req, res, 'Error al reportar resultado', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const capitanDocumento = await obtenerCapitanParticipante(usuario, documento, partida);
    const { marcadorPropio, marcadorRival } = req.body || {};
    ejecutarReglasDominio(() => partida.registrarResultado(
      capitanDocumento,
      marcadorPropio,
      marcadorRival
    ));
  });
});

router.post('/:id/disputa', async (req, res) => {
  await modificarPartida(req, res, 'Error al abrir disputa', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['CAPITAN']);
    const capitanDocumento = await obtenerCapitanParticipante(usuario, documento, partida);
    const motivo = req.body && req.body.motivo;
    if (typeof motivo !== 'string' || !motivo.trim()) {
      throw new ErrorSolicitud('Describe el motivo de la disputa.', 400);
    }
    ejecutarReglasDominio(() => partida.abrirDisputa(capitanDocumento, motivo.trim()));
  });
});

router.post('/:id/dictamen', async (req, res) => {
  await modificarPartida(req, res, 'Error al emitir dictamen', async ({ documento, partida }) => {
    const usuario = await obtenerUsuario(req, ['ARBITRO']);
    if (!partida.disputa) throw new ErrorSolicitud('La partida no tiene una disputa abierta.', 409);
    const { equipoGanadorId, justificacion } = req.body || {};
    const ganador = partida.equipos.find((equipo) => equipo.id === equipoGanadorId);
    if (typeof justificacion !== 'string' || !justificacion.trim()) {
      throw new ErrorSolicitud('La justificación del dictamen es obligatoria.', 400);
    }
    const arbitro = new Arbitro(String(usuario._id), usuario.nombre, usuario.correo);
    ejecutarReglasDominio(() => arbitro.asignarDisputa(partida.disputa));
    ejecutarReglasDominio(() => partida.disputa.resolver(arbitro, ganador, justificacion.trim()));
  });
});

module.exports = router;

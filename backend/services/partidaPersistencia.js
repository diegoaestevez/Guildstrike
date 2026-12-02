const Partida = require('../models/Partida');
const Disputa = require('../models/Disputa');
const Evidencia = require('../models/Evidencia');
const EventoPartida = require('../models/EventoPartida');
const ReporteResultado = require('../models/ReporteResultado');
const Arbitro = require('../models/Arbitro');
const { crearEquipoDominio } = require('./dominioPersistencia');

function equipoPorId(equipos, id) {
  return equipos.find((equipo) => equipo.id === String(id));
}

function crearPartidaDominio(documento) {
  const equipos = documento.equipos.map(crearEquipoDominio);
  const partida = new Partida(documento.id, equipos[0], equipos[1], documento.fechaProgramada);
  partida.estado = documento.estado;
  partida.fechaFin = documento.fechaFin || null;
  partida.ganador = documento.ganador ? equipoPorId(equipos, documento.ganador._id || documento.ganador) : null;

  (documento.marcadoresReportados || []).forEach((reporte) => {
    const equipo = equipoPorId(equipos, reporte.equipo._id || reporte.equipo);
    if (equipo) {
      partida.reportes.push(new ReporteResultado(
        equipo.capitan,
        equipo,
        reporte.marcadorPropio,
        reporte.marcadorRival,
        reporte.fecha
      ));
    }
  });

  (documento.evidencias || []).forEach((registro) => {
    const equipo = equipoPorId(equipos, registro.equipo._id || registro.equipo);
    if (equipo) {
      partida.evidencias.push({
        equipo,
        evidencia: new Evidencia(registro.evidencia)
      });
    }
  });

  if (documento.disputa) {
    const solicitante = documento.disputa.solicitante;
    const equipoSolicitante = equipos.find(
      (equipo) => String(equipo.capitan.id) === String(solicitante._id || solicitante)
    );
    const ticket = new Disputa(
      partida,
      equipoSolicitante ? equipoSolicitante.capitan : solicitante,
      documento.disputa.motivo
    );
    ticket.estado = documento.disputa.estado;
    ticket.fechaCreacion = documento.disputa.fechaCreacion;
    ticket.fechaResolucion = documento.disputa.fechaResolucion;
    ticket.justificacion = documento.disputa.justificacion;
    ticket.equipoGanador = documento.disputa.equipoGanador
      ? equipoPorId(equipos, documento.disputa.equipoGanador._id || documento.disputa.equipoGanador)
      : null;
    if (documento.disputa.arbitro) {
      const arbitroDocumento = documento.disputa.arbitro;
      ticket.arbitro = new Arbitro(
        String(arbitroDocumento._id || arbitroDocumento),
        arbitroDocumento.nombre || '',
        arbitroDocumento.correo || ''
      );
    }
    partida.disputa = ticket;
  }

  (documento.eventos || []).forEach((evento) => {
    let usuario = null;
    if (evento.usuario) {
      const usuarioDocumento = evento.usuario;
      usuario = {
        id: String(usuarioDocumento._id || usuarioDocumento),
        nombre: evento.usuarioNombre || usuarioDocumento.nombre || '',
        rol: evento.usuarioRol || usuarioDocumento.rol || ''
      };
    }
    partida.eventos.push(new EventoPartida(evento.tipo, usuario, evento.descripcion, evento.fecha));
  });

  return partida;
}

function persistirPartidaDominio(documento, partida) {
  documento.estado = partida.estado;
  documento.fechaFin = partida.fechaFin;
  documento.marcadoresReportados = partida.reportes.map((reporte) => ({
    capitan: reporte.capitan.id,
    equipo: reporte.equipo.id,
    marcadorPropio: reporte.marcadorPropio,
    marcadorRival: reporte.marcadorRival,
    fecha: reporte.fecha
  }));
  documento.evidencias = partida.evidencias.map((registro) => ({
    equipo: registro.equipo.id,
    evidencia: {
      nombre: registro.evidencia.nombre,
      tipo: registro.evidencia.tipo,
      tamanoBytes: registro.evidencia.tamanoBytes,
      fechaCarga: registro.evidencia.fechaCarga,
      contenido: registro.evidencia.contenido
    }
  }));
  documento.disputa = partida.disputa
    ? {
      estado: partida.disputa.estado,
      motivo: partida.disputa.motivo,
      solicitante: partida.disputa.solicitante.id,
      arbitro: partida.disputa.arbitro ? partida.disputa.arbitro.id : null,
      equipoGanador: partida.disputa.equipoGanador ? partida.disputa.equipoGanador.id : null,
      fechaCreacion: partida.disputa.fechaCreacion,
      fechaResolucion: partida.disputa.fechaResolucion,
      justificacion: partida.disputa.justificacion
    }
    : null;
  documento.ganador = partida.ganador ? partida.ganador.id : null;
  documento.eventos = partida.eventos.map((evento) => ({
    tipo: evento.tipo,
    usuario: evento.usuario ? evento.usuario.id : null,
    usuarioNombre: evento.usuario ? evento.usuario.nombre : null,
    usuarioRol: evento.usuario ? evento.usuario.rol : null,
    descripcion: evento.descripcion,
    fecha: evento.fecha
  }));
}

module.exports = { crearPartidaDominio, persistirPartidaDominio };

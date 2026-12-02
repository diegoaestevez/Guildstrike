const TorneoPersistido = require('../persistence/Torneo');

function idDe(valor) {
  if (!valor) return null;
  return String(valor._id || valor);
}

async function archivarTorneosFinalizados() {
  const torneos = await TorneoPersistido.find({ estado: 'FINALIZADO' }).populate([
    { path: 'arbitroAsignado', select: 'nombre' },
    { path: 'equipos', select: 'nombre juego' },
    { path: 'rondas.partidas.equipos', select: 'nombre' },
    { path: 'rondas.partidas.ganador', select: 'nombre' }
  ]);
  let archivados = 0;

  for (const torneo of torneos) {
    let requiereGuardar = false;
    if (torneo.equipos.length) {
      if (!torneo.equiposHistoricos.length) {
        torneo.equiposHistoricos = torneo.equipos.map(idDe);
      }
      torneo.equipos = [];
      requiereGuardar = true;
    }

    if (torneo.arbitroAsignado) {
      torneo.arbitroHistorico = idDe(torneo.arbitroAsignado);
      torneo.arbitroAsignado = null;
      requiereGuardar = true;
    }

    const rondaFinal = torneo.rondas[torneo.rondas.length - 1];
    const partidaFinal = rondaFinal
      && rondaFinal.partidas.find((partida) => partida.ganador);
    if (!torneo.campeon && partidaFinal) {
      torneo.campeon = idDe(partidaFinal.ganador);
      torneo.campeonNombre = partidaFinal.ganador.nombre || null;
      requiereGuardar = true;
    }

    if (!torneo.finalizadoEn) {
      torneo.finalizadoEn = partidaFinal && partidaFinal.fechaFin
        ? partidaFinal.fechaFin
        : torneo.updatedAt || new Date();
      requiereGuardar = true;
    }

    torneo.rondas.forEach((ronda) => {
      ronda.partidas.forEach((partida) => {
        if (!partida.nombresEquipos || !partida.nombresEquipos.length) {
          partida.nombresEquipos = partida.equipos.map((equipo) => equipo.nombre || '');
          requiereGuardar = true;
        }
      });
    });

    if (requiereGuardar) {
      await torneo.save();
      archivados += 1;
    }
  }

  return archivados;
}

module.exports = archivarTorneosFinalizados;

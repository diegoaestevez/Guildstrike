const usuarioHistoria = window.GuildstrikeSession.read();
const listaHistoriaPartidas = document.querySelector('[data-history-matches]');
const listaHistoriaTorneos = document.querySelector('[data-history-tournaments]');

function nodoHistoria(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}

function renderizarTorneoHistoria(torneo, finalizadas) {
  const tarjeta = nodoHistoria('article', 'history-card tournament-history-card');
  const identidad = nodoHistoria('div', 'tournament-identity');
  identidad.append(nodoHistoria('div', 'game-icon valorant', 'GS'));
  const detalles = nodoHistoria('div');
  const resumen = [
    `${finalizadas} of ${torneo.rondas.reduce((sum, ronda) => sum + ronda.partidas.length, 0)} matches finalized`,
    `Tournament status: ${torneo.estado.replaceAll('_', ' ')}`
  ];
  if (torneo.campeon) resumen.push(`Champion: ${torneo.campeon.nombre}`);
  if (torneo.arbitroHistorico) resumen.push(`Referee: ${torneo.arbitroHistorico.nombre}`);
  if (torneo.finalizadoEn) {
    resumen.push(`Completed ${new Date(torneo.finalizadoEn).toLocaleString()}`);
  }
  detalles.append(
    nodoHistoria('span', 'game-label', 'Guildstrike · Single elimination'),
    nodoHistoria('h2', '', torneo.nombre),
    nodoHistoria('p', '', resumen.join(' · '))
  );
  identidad.append(detalles);
  const enlace = nodoHistoria('a', 'open-button', 'View bracket');
  enlace.href = `./bracket.html?id=${encodeURIComponent(torneo.id)}`;
  tarjeta.append(identidad, enlace);
  return tarjeta;
}

function establecerIdentidad() {
  if (!usuarioHistoria) {
    window.location.replace('./login.html');
    return false;
  }
  document.querySelectorAll('[data-user-name]').forEach((nodo) => {
    nodo.textContent = usuarioHistoria.nombre;
  });
  document.querySelectorAll('[data-user-role]').forEach((nodo) => {
    nodo.textContent = usuarioHistoria.rol;
  });
  const avatar = document.querySelector('[data-user-avatar]');
  const iniciales = usuarioHistoria.nombre.split(/\s+/).slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase()).join('');
  avatar.insertBefore(document.createTextNode(iniciales), avatar.firstChild);
  document.querySelector('[data-logout]').addEventListener('click', () => {
    window.GuildstrikeSession.logout();
  });
  return true;
}

async function cargarHistorial() {
  listaHistoriaPartidas.replaceChildren();
  listaHistoriaTorneos.replaceChildren();
  try {
    const query = `?historial=true&usuarioId=${encodeURIComponent(usuarioHistoria.id)}`;
    const [respuestaPartidas, respuestaTorneos] = await Promise.all([
      window.GuildstrikeApi.request(`/api/partidas${query}`),
      window.GuildstrikeApi.request('/api/torneos')
    ]);
    const partidas = respuestaPartidas.partidas;
    const finalizadas = partidas.filter((partida) => partida.estado === 'FINALIZADA').length;
    const auditadas = partidas.filter((partida) => partida.estado === 'AUDITADA').length;
    document.querySelector('[data-history-count]').textContent = String(partidas.length);
    document.querySelector('[data-history-finalized]').textContent = String(finalizadas);
    document.querySelector('[data-history-audited]').textContent = String(auditadas);
    document.querySelector('[data-history-events]').textContent = String(
      partidas.reduce((sum, partida) => sum + partida.eventos.length, 0)
    );

    const torneosConResultados = respuestaTorneos.torneos.map((torneo) => {
      const partidasDelTorneo = partidas.filter((partida) => partida.torneo.id === torneo.id);
      return {
        torneo,
        finalizadas: partidasDelTorneo.filter(
          (partida) => ['FINALIZADA', 'AUDITADA'].includes(partida.estado)
        ).length
      };
    }).filter((resultado) => resultado.finalizadas > 0);

    if (!torneosConResultados.length) {
      listaHistoriaTorneos.append(nodoHistoria('p', 'history-empty', 'No tournaments have finalized or audited matches yet.'));
    } else {
      torneosConResultados.forEach(({ torneo, finalizadas: total }) => {
        listaHistoriaTorneos.append(renderizarTorneoHistoria(torneo, total));
      });
    }

    if (!partidas.length) {
      listaHistoriaPartidas.append(nodoHistoria('p', 'history-empty', 'No finalized or audited matches are available.'));
      return;
    }
    partidas.forEach((partida) => {
      const tarjeta = nodoHistoria('article', 'history-card match-history-card');
      tarjeta.append(
        nodoHistoria('div', 'outcome-strip'),
        nodoHistoria('div', 'tournament-identity', '')
      );
      const identidad = tarjeta.querySelector('.tournament-identity');
      identidad.append(nodoHistoria('div', 'game-icon valorant', 'GS'));
      const titulo = nodoHistoria('div');
      const ultimaFecha = partida.fechaFin
        || (partida.eventos.length ? partida.eventos[partida.eventos.length - 1].fecha : null);
      titulo.append(
        nodoHistoria('span', 'result match-result-label',
          partida.estado.replaceAll('_', ' ')),
        nodoHistoria('div', 'game-label', `${partida.torneo.nombre} · Round ${partida.ronda}`),
        nodoHistoria('h2', '', `Match ${String(partida.id).split('-').slice(-2).join('-')}`),
        nodoHistoria('p', '', `Completed ${ultimaFecha ? new Date(ultimaFecha).toLocaleString() : 'date unavailable'}`)
      );
      identidad.append(titulo);
      tarjeta.append(identidad);
      tarjeta.append(window.GuildstrikePartidas.render(partida, cargarHistorial));
      listaHistoriaPartidas.append(tarjeta);
    });
  } catch (error) {
    listaHistoriaPartidas.append(nodoHistoria('p', 'history-empty', error.message));
    listaHistoriaTorneos.append(nodoHistoria('p', 'history-empty', error.message));
  }
}

if (establecerIdentidad()) cargarHistorial();

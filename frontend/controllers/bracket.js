const usuarioBracket = window.GuildstrikeSession.read();
const contenedorBracket = document.querySelector('[data-bracket]');
contenedorBracket.replaceChildren();

function nodoBracket(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function renderizarRonda(ronda, partidas) {
  const seccion = nodoBracket('section', 'round round-1');
  const encabezado = nodoBracket('h2', 'round-title', `Round ${ronda.numero}`);
  const partidos = nodoBracket('span', '', `${ronda.partidas.length} fixtures`);
  encabezado.append(partidos);
  seccion.append(encabezado);

  const lista = nodoBracket('div', 'matches');
  ronda.partidas.forEach((partida, indice) => {
    const fixture = nodoBracket('article', 'match');
    fixture.append(nodoBracket('p', 'fixture', `Fixture ${partida.id || indice + 1}`));
    const tarjeta = nodoBracket('div', 'match-card');
    const partidaReal = partidas.get(String(partida.id));
    partida.equipos.forEach((equipo) => {
      const fila = nodoBracket('div', 'team');
      fila.append(nodoBracket('span', 'team-name', equipo.nombre));
      const reporte = partidaReal && partidaReal.marcadoresReportados
        .find((item) => item.equipo.id === equipo.id);
      fila.append(nodoBracket('span', 'score', reporte ? String(reporte.marcadorPropio) : '—'));
      tarjeta.append(fila);
    });
    fixture.append(tarjeta);
    if (partidaReal) {
      fixture.append(window.GuildstrikePartidas.render(partidaReal, cargarBracket));
    }
    lista.append(fixture);
  });
  seccion.append(lista);
  return seccion;
}

function renderizarTorneo(torneo, partidas) {
  document.title = `${torneo.nombre} Bracket — Guildstrike`;
  document.querySelector('[data-bracket-eyebrow]').textContent =
    `${torneo.formato.replaceAll('_', ' ')} · ${torneo.estado.replaceAll('_', ' ')}`;
  document.querySelector('[data-bracket-title]').textContent = `${torneo.nombre} Bracket`;
  const partidos = torneo.rondas.reduce((total, ronda) => total + ronda.partidas.length, 0);
  document.querySelector('[data-bracket-description]').textContent = torneo.rondas.length
    ? `${torneo.equipos.length} teams · ${partidos} fixtures in ${torneo.rondas.length} round(s).`
    : `${torneo.equipos.length} teams registered. The bracket will appear once registration closes.`;

  contenedorBracket.replaceChildren();
  if (!torneo.rondas.length) {
    const vacio = nodoBracket('p', 'bracket-empty', 'No rounds generated yet.');
    contenedorBracket.append(vacio);
    return;
  }
  torneo.rondas.forEach((ronda) => contenedorBracket.append(renderizarRonda(ronda, partidas)));

  const pase = torneo.rondas.find((ronda) => ronda.paseAutomatico)?.paseAutomatico;
  if (pase) {
    const avance = nodoBracket('aside', 'champion');
    avance.append(
      nodoBracket('span', '', 'Automatic advance'),
      nodoBracket('strong', '', pase.nombre)
    );
    contenedorBracket.append(avance);
  }
}

async function cargarBracket() {
  const id = new URLSearchParams(window.location.search).get('id');
  const [datos, respuestaPartidas] = await Promise.all([
    id
      ? window.GuildstrikeApi.request(`/api/torneos/${encodeURIComponent(id)}`)
      : window.GuildstrikeApi.request('/api/torneos'),
    window.GuildstrikeApi.request('/api/partidas')
  ]);
  const torneo = id ? datos.torneo : datos.torneos[0];
  if (!torneo) throw new Error('No tournaments are available yet.');
  const partidas = new Map(
    respuestaPartidas.partidas
      .filter((partida) => partida.torneo.id === torneo.id)
      .map((partida) => [String(partida.id), partida])
  );
  renderizarTorneo(torneo, partidas);
}

if (!usuarioBracket) {
  window.location.replace('./login.html');
} else {
  cargarBracket().catch((error) => {
    contenedorBracket.replaceChildren(nodoBracket('p', 'bracket-empty', error.message));
  });
}

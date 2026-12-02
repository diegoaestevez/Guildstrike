const usuarioBracket = window.GuildstrikeSession.read();
const contenedorBracket = document.querySelector('[data-bracket]');
const dialogoPartida = document.querySelector('[data-match-dialog]');
const cuerpoDialogoPartida = document.querySelector('[data-match-dialog-body]');
const tituloDialogoPartida = document.querySelector('[data-match-dialog-title]');
let torneoActual = null;
let partidasActuales = new Map();
let firmaBracketActual = null;
let cargaBracketActiva = null;

contenedorBracket.replaceChildren();

function nodoBracket(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function obtenerPartidasPorRonda(cantidadEquipos) {
  const conteos = [];
  let equipos = cantidadEquipos;
  while (equipos > 1) {
    conteos.push(Math.floor(equipos / 2));
    equipos = Math.ceil(equipos / 2);
  }
  return conteos;
}

function abrirDetallePartida(partida, fixtureLabel) {
  if (!partida || !window.GuildstrikePartidas) return;
  tituloDialogoPartida.textContent =
    `${torneoActual.nombre} · Round ${partida.ronda} · ${fixtureLabel}`;

  async function actualizarDetalle() {
    await cargarBracket();
    const partidaActualizada = partidasActuales.get(String(partida.id));
    if (partidaActualizada) abrirDetallePartida(partidaActualizada, fixtureLabel);
  }

  cuerpoDialogoPartida.replaceChildren(
    window.GuildstrikePartidas.render(partida, actualizarDetalle)
  );
  if (!dialogoPartida.open) dialogoPartida.showModal();
}

function crearSlotPartida(ronda, indice, totalRondas, partida, conteoBase, conteoRonda) {
  const partidaReal = partida && partida.id
    ? partidasActuales.get(String(partida.id))
    : null;
  const fixture = nodoBracket('article', `match${partidaReal ? '' : ' is-placeholder'}`);
  const trigger = nodoBracket(
    'button',
    'fixture-trigger',
    `Fixture ${ronda.numero}-${indice + 1}`
  );
  trigger.type = 'button';
  trigger.disabled = !partidaReal;
  const tieneClasificado = partida && partida.equipos.some((equipo) => equipo.id || equipo.avanza);
  trigger.setAttribute('aria-label', partidaReal
    ? `View details for round ${ronda.numero}, fixture ${indice + 1}`
    : `Round ${ronda.numero}, fixture ${tieneClasificado ? 'waiting for its opponent' : 'waiting for qualified teams'}`);
  if (partidaReal) {
    trigger.addEventListener('click', () => {
      abrirDetallePartida(partidaReal, `Fixture ${ronda.numero}-${indice + 1}`);
    });
  }
  fixture.append(trigger);

  const tarjeta = nodoBracket('div', 'match-card');
  const ganadorId = partidaReal && partidaReal.ganador ? partidaReal.ganador.id : null;
  const equipos = partida ? partida.equipos : [{ nombre: 'TBD' }, { nombre: 'TBD' }];
  equipos.forEach((equipo) => {
    const fila = nodoBracket(
      'div',
      `team${(ganadorId && equipo.id === ganadorId) || equipo.avanza ? ' winner' : ''}`
    );
    fila.append(nodoBracket('span', 'team-name', equipo.nombre));
    const reportes = partidaReal && Array.isArray(partidaReal.marcadoresReportados)
      ? partidaReal.marcadoresReportados
      : [];
    const reporte = reportes.find((item) => item.equipo.id === equipo.id);
    fila.append(nodoBracket(
      'span',
      'score',
      reporte ? String(reporte.marcadorPropio) : '—'
    ));
    tarjeta.append(fila);
  });
  fixture.append(tarjeta);

  const span = Math.max(1, Math.floor(conteoBase / Math.max(1, conteoRonda)));
  fixture.style.gridRow = `span ${span}`;
  fixture.dataset.matchIndex = String(indice);
  fixture.dataset.roundNumber = String(ronda.numero);
  fixture.dataset.roundIndex = String(totalRondas);
  return fixture;
}

function renderizarRonda(ronda, indice, conteosRondas, conteoBase) {
  const totalRondas = conteosRondas.length;
  const esFinal = indice === totalRondas - 1;
  const titulo = esFinal
    ? 'Final'
    : totalRondas - indice === 2 ? 'Semifinal'
      : totalRondas - indice === 3 ? 'Quarterfinal'
        : `Round ${indice + 1}`;
  const seccion = nodoBracket('section', `round round-${indice + 1}`);
  const encabezado = nodoBracket('h2', 'round-title', titulo);
  encabezado.append(nodoBracket(
    'span',
    '',
    `${ronda.partidas.length || conteosRondas[indice]} fixture${conteosRondas[indice] === 1 ? '' : 's'}`
  ));
  seccion.append(encabezado);

  const paseAutomatico = nodoBracket(
    'p',
    `round-bye${ronda.paseAutomatico ? '' : ' is-empty'}`,
    ronda.paseAutomatico ? `Bye: ${ronda.paseAutomatico.nombre} advances` : ''
  );
  if (!ronda.paseAutomatico) paseAutomatico.setAttribute('aria-hidden', 'true');
  seccion.append(paseAutomatico);

  const lista = nodoBracket('div', 'matches');
  lista.style.setProperty('--match-slot-count', String(conteoBase));
  const conteo = Math.max(conteosRondas[indice], ronda.partidas.length);
  for (let matchIndex = 0; matchIndex < conteo; matchIndex += 1) {
    lista.append(crearSlotPartida(
      ronda,
      matchIndex,
      totalRondas,
      ronda.partidas[matchIndex],
      conteoBase,
      conteosRondas[indice]
    ));
  }
  seccion.append(lista);
  return seccion;
}

function dibujarConectores() {
  const bracket = contenedorBracket;
  const conectoresAnteriores = bracket.querySelector('.bracket-connectors');
  if (conectoresAnteriores) conectoresAnteriores.remove();
  const rondas = [...bracket.querySelectorAll('.round')];
  if (rondas.length < 2) return;

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  const bounds = bracket.getBoundingClientRect();
  const ancho = bracket.scrollWidth;
  const alto = bracket.scrollHeight;
  svg.classList.add('bracket-connectors');
  svg.setAttribute('viewBox', `0 0 ${ancho} ${alto}`);
  svg.setAttribute('width', String(ancho));
  svg.setAttribute('height', String(alto));
  svg.setAttribute('aria-hidden', 'true');

  rondas.slice(0, -1).forEach((ronda, rondaIndex) => {
    const origenes = [...ronda.querySelectorAll('.match')];
    const destinos = [...rondas[rondaIndex + 1].querySelectorAll('.match')];
    destinos.forEach((destino, indiceDestino) => {
      const origenA = origenes[indiceDestino * 2];
      const origenB = origenes[indiceDestino * 2 + 1];
      if (!destino) return;
      const destinoCard = destino.querySelector('.match-card');
      if (!destinoCard) return;
      const destinoRect = destinoCard.getBoundingClientRect();
      const xFin = destinoRect.left - bounds.left;
      const yFin = destinoRect.top + destinoRect.height / 2 - bounds.top;
      const camino = document.createElementNS(svgNs, 'path');
      let d;
      if (origenA && origenB) {
        const cardA = origenA.querySelector('.match-card');
        const cardB = origenB.querySelector('.match-card');
        if (!cardA || !cardB) return;
        const rectA = cardA.getBoundingClientRect();
        const rectB = cardB.getBoundingClientRect();
        const xInicioA = rectA.right - bounds.left;
        const xInicioB = rectB.right - bounds.left;
        const yA = rectA.top + rectA.height / 2 - bounds.top;
        const yB = rectB.top + rectB.height / 2 - bounds.top;
        const xMedio = Math.max(xInicioA, xInicioB)
          + (xFin - Math.max(xInicioA, xInicioB)) / 2;
        const yMedio = (yA + yB) / 2;
        d = `M ${xInicioA} ${yA} H ${xMedio} `
          + `M ${xInicioB} ${yB} H ${xMedio} `
          + `M ${xMedio} ${yA} V ${yB} `
          + `M ${xMedio} ${yMedio} V ${yFin} H ${xFin}`;
      } else {
        const origen = origenA || origenB;
        if (!origen) return;
        const origenCard = origen.querySelector('.match-card');
        if (!origenCard) return;
        const origenRect = origenCard.getBoundingClientRect();
        const xInicio = origenRect.right - bounds.left;
        const yInicio = origenRect.top + origenRect.height / 2 - bounds.top;
        const xMedio = xInicio + (xFin - xInicio) / 2;
        d = `M ${xInicio} ${yInicio} H ${xMedio} V ${yFin} H ${xFin}`;
      }
      camino.setAttribute('d', d);
      camino.setAttribute('class', 'bracket-connector');
      svg.append(camino);
    });
  });
  bracket.prepend(svg);
}

function crearRondasVisibles(torneo, conteosRondas) {
  const rondas = conteosRondas.map((conteo, indice) => (
    torneo.rondas[indice] || {
      numero: indice + 1,
      partidas: [],
      paseAutomatico: null
    }
  ));

  for (let indice = torneo.rondas.length; indice < rondas.length; indice += 1) {
    const rondaAnterior = rondas[indice - 1];
    const clasificados = [];
    (rondaAnterior.partidas || []).forEach((partida) => {
      const resultado = partida.id
        ? partidasActuales.get(String(partida.id))
        : null;
      clasificados.push(resultado && resultado.ganador
        ? { ...resultado.ganador, avanza: true }
        : { nombre: 'TBD' });
    });
    if (rondaAnterior.paseAutomatico) {
      clasificados.push({ ...rondaAnterior.paseAutomatico, avanza: true });
    }

    const partidas = [];
    for (let indiceEquipo = 0; indiceEquipo + 1 < clasificados.length; indiceEquipo += 2) {
      partidas.push({
        id: null,
        equipos: [clasificados[indiceEquipo], clasificados[indiceEquipo + 1]]
      });
    }
    rondas[indice] = {
      numero: indice + 1,
      partidas,
      paseAutomatico: clasificados.length % 2 ? clasificados[classificados.length - 1] : null
    };
  }
  return rondas;
}

function renderizarTorneo(torneo) {
  torneoActual = torneo;
  document.title = `${torneo.nombre} Bracket — Guildstrike`;
  document.querySelector('[data-bracket-eyebrow]').textContent =
    `${torneo.formato.replaceAll('_', ' ')} · ${torneo.estado.replaceAll('_', ' ')}`;
  document.querySelector('[data-bracket-title]').textContent = `${torneo.nombre} Bracket`;
  const partidas = torneo.rondas.reduce((total, ronda) => total + ronda.partidas.length, 0);
  document.querySelector('[data-bracket-description]').textContent = torneo.rondas.length
    ? `${torneo.equipos.length} teams · ${partidas} fixtures played or scheduled across ${torneo.rondas.length} generated round(s).`
    : `${torneo.equipos.length} teams registered. The bracket will appear once registration closes.`;

  contenedorBracket.replaceChildren();
  if (!torneo.rondas.length) {
    contenedorBracket.append(nodoBracket('p', 'bracket-empty', 'No rounds generated yet.'));
    return;
  }

  const conteosRondas = obtenerPartidasPorRonda(torneo.equipos.length);
  while (conteosRondas.length < torneo.rondas.length) {
    conteosRondas.push(Math.max(1, Math.floor(conteosRondas[conteosRondas.length - 1] / 2)));
  }
  const conteoBase = Math.max(1, conteosRondas[0] || 1);
  const rondasParaRenderizar = crearRondasVisibles(torneo, conteosRondas);
  rondasParaRenderizar.forEach((ronda, indice) => {
    const conteoRonda = conteosRondas[indice] || 1;
    const rondaConSlots = {
      ...ronda,
      partidas: [...ronda.partidas]
    };
    while (rondaConSlots.partidas.length < conteoRonda) {
      rondaConSlots.partidas.push(null);
    }
    contenedorBracket.append(renderizarRonda(
      rondaConSlots,
      indice,
      conteosRondas,
      conteoBase
    ));
  });

  const rondaFinal = torneo.rondas[torneo.rondas.length - 1];
  const partidaFinal = rondaFinal && rondaFinal.partidas[rondaFinal.partidas.length - 1];
  const campeon = partidaFinal && partidasActuales.get(String(partidaFinal.id));
  if (campeon && campeon.ganador) {
    const insignia = nodoBracket('aside', 'champion');
    insignia.append(
      nodoBracket('span', '', 'Tournament champion'),
      nodoBracket('strong', '', campeon.ganador.nombre)
    );
    contenedorBracket.append(insignia);
  }
  requestAnimationFrame(dibujarConectores);
}

function cargarBracket() {
  if (cargaBracketActiva) return cargaBracketActiva;
  const solicitud = cargarDatosBracket();
  cargaBracketActiva = solicitud;
  solicitud.then(
    () => {
      if (cargaBracketActiva === solicitud) cargaBracketActiva = null;
    },
    () => {
      if (cargaBracketActiva === solicitud) cargaBracketActiva = null;
    }
  );
  return solicitud;
}

async function cargarDatosBracket() {
  const id = new URLSearchParams(window.location.search).get('id');
  const [datos, respuestaPartidas] = await Promise.all([
    id
      ? window.GuildstrikeApi.request(`/api/torneos/${encodeURIComponent(id)}`)
      : window.GuildstrikeApi.request('/api/torneos'),
    window.GuildstrikeApi.request('/api/partidas')
  ]);
  const torneo = id ? datos.torneo : datos.torneos[0];
  if (!torneo) throw new Error('No tournaments are available yet.');
  const partidas = respuestaPartidas.partidas.filter(
    (partida) => partida.torneo.id === torneo.id
  );
  const firma = JSON.stringify({ torneo, partidas });
  if (firma === firmaBracketActual) return;
  firmaBracketActual = firma;
  partidasActuales = new Map(partidas.map((partida) => [String(partida.id), partida]));
  renderizarTorneo(torneo);
}

dialogoPartida.querySelector('[data-match-dialog-close]').addEventListener('click', () => {
  dialogoPartida.close();
});
dialogoPartida.addEventListener('click', (event) => {
  if (event.target === dialogoPartida) dialogoPartida.close();
});
window.addEventListener('resize', () => requestAnimationFrame(dibujarConectores));
window.setInterval(() => {
  if (!document.hidden) {
    cargarBracket().catch((error) => console.error('Unable to refresh tournament bracket:', error));
  }
}, 10000);

if (!usuarioBracket) {
  window.location.replace('./login.html');
} else {
  const avatar = document.querySelector('[data-user-avatar]');
  const iniciales = usuarioBracket.nombre.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase()).join('');
  avatar.insertBefore(document.createTextNode(iniciales), avatar.firstChild);
  avatar.setAttribute('aria-label', `${usuarioBracket.nombre}, ${usuarioBracket.rol}`);
  document.querySelector('[data-user-name]').textContent = usuarioBracket.nombre;
  document.querySelector('[data-user-role]').textContent = usuarioBracket.rol.replace('_', ' ');
  document.querySelector('[data-logout]').addEventListener('click', () => {
    window.GuildstrikeSession.logout();
  });
  cargarBracket().catch((error) => {
    contenedorBracket.replaceChildren(nodoBracket('p', 'bracket-empty', error.message));
  });
}

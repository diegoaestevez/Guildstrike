const usuarioTorneos = window.GuildstrikeSession.read();
const listaTorneos = document.querySelector('[data-tournament-list]');
const formularioTorneo = document.querySelector('[data-create-tournament-form]');
const herramientasInscripcion = document.querySelector('[data-registration-tools]');
const selectorEquipo = document.querySelector('[data-registration-team]');
const mensajeCrearTorneo = document.querySelector('[data-create-message]');
const mensajeInscripcion = document.querySelector('[data-registration-message]');
let equiposDelCapitan = [];

function elementoTorneo(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function gameIcono() {
  const icono = elementoTorneo('div', 'game-icon valorant', 'GS');
  return icono;
}

function renderizarTorneo(torneo) {
  const card = elementoTorneo('article', `wide-card${torneo.rondas.length ? ' featured' : ''}`);
  card.append(elementoTorneo('div', 'card-accent'));

  const identidad = elementoTorneo('div', 'tournament-identity');
  identidad.append(gameIcono());
  const info = elementoTorneo('div');
  const estado = elementoTorneo('span', `status ${torneo.estado === 'ACTIVO' ? 'upcoming' : 'live'}`,
    torneo.estado === 'ACTIVO' ? 'Registration open' : 'In progress');
  info.append(
    estado,
    elementoTorneo('div', 'game-label', 'Guildstrike · Single elimination'),
    elementoTorneo('h2', '', torneo.nombre),
    elementoTorneo(
      'p',
      '',
      `${torneo.equipos.length} registered teams · min. ${torneo.tamanoMinimoEquipo || 4} players`
    )
  );
  identidad.append(info);
  card.append(identidad);

  const progreso = elementoTorneo('div', 'tournament-progress');
  const fila = elementoTorneo('div', 'bracket-row');
  fila.append(
    elementoTorneo('span', '', torneo.rondas.length ? 'Bracket' : 'Registration'),
    elementoTorneo('strong', '', torneo.rondas.length ? `${torneo.rondas.length} rounds` : torneo.estado)
  );
  progreso.append(fila, elementoTorneo('small', '', `Created ${new Date(torneo.creadoEn).toLocaleDateString()}`));
  card.append(progreso);

  const stats = elementoTorneo('div', 'tournament-stats');
  const registered = elementoTorneo('div');
  registered.append(elementoTorneo('span', '', 'Registered teams'));
  registered.append(elementoTorneo('strong', '', String(torneo.equipos.length)));
  const status = elementoTorneo('div');
  status.append(elementoTorneo('span', '', 'Status'));
  status.append(elementoTorneo('strong', '', torneo.estado.replace('_', ' ')));
  const rosterMinimum = elementoTorneo('div');
  rosterMinimum.append(elementoTorneo('span', '', 'Minimum roster'));
  rosterMinimum.append(elementoTorneo('strong', '', `${torneo.tamanoMinimoEquipo || 4} players`));
  stats.append(registered, status, rosterMinimum);
  const bracketLink = elementoTorneo('a', 'open-button', 'View bracket');
  bracketLink.href = `./bracket.html?id=${encodeURIComponent(torneo.id)}`;
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrow.setAttribute('viewBox', '0 0 24 24');
  arrow.setAttribute('aria-hidden', 'true');
  const arrowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  arrowPath.setAttribute('d', 'm9 5 7 7-7 7');
  arrow.append(arrowPath);
  bracketLink.append(arrow);
  stats.append(bracketLink);
  card.append(stats);

  const controles = elementoTorneo('div', 'tournament-controls');
  if (usuarioTorneos.rol === 'CAPITAN' && torneo.estado === 'ACTIVO') {
    const minRoster = torneo.tamanoMinimoEquipo || 4;
    const equipoElegible = equiposDelCapitan.some((equipo) => equipo.integrantes.length + 1 >= minRoster);
    const registrar = elementoTorneo('button', 'open-button', 'Register team');
    registrar.type = 'button';
    registrar.disabled = !equipoElegible;
    registrar.title = equipoElegible ? '' : `A team needs at least ${minRoster} players, including the captain.`;
    registrar.addEventListener('click', () => inscribirEquipo(torneo));
    controles.append(registrar);
  }
  if (usuarioTorneos.rol === 'ADMINISTRADOR' && torneo.estado === 'ACTIVO') {
    const cerrar = elementoTorneo('button', 'open-button', 'Close registration');
    cerrar.type = 'button';
    cerrar.disabled = torneo.equipos.length < 4;
    cerrar.title = cerrar.disabled ? 'At least four valid teams are required.' : '';
    cerrar.addEventListener('click', () => cerrarInscripciones(torneo.id));
    controles.append(cerrar);
  }
  if (controles.childElementCount) card.append(controles);
  return card;
}

async function cargarTorneos() {
  listaTorneos.replaceChildren();
  try {
    const resultado = await window.GuildstrikeApi.request('/api/torneos');
    document.querySelector('[data-tournament-count]').textContent = String(resultado.torneos.length);
    if (!resultado.torneos.length) {
      listaTorneos.append(elementoTorneo('p', 'empty-tournaments', 'No tournaments have been created yet.'));
      return;
    }
    resultado.torneos.forEach((torneo) => listaTorneos.append(renderizarTorneo(torneo)));
  } catch (error) {
    listaTorneos.append(elementoTorneo('p', 'empty-tournaments', error.message));
  }
}

async function cargarEquiposInscribibles() {
  if (usuarioTorneos.rol !== 'CAPITAN') return;
  try {
    const resultado = await window.GuildstrikeApi.request(
      `/api/equipos?usuarioId=${encodeURIComponent(usuarioTorneos.id)}`
    );
    equiposDelCapitan = resultado.equipos.filter((equipo) => equipo.capitan.id === usuarioTorneos.id);
    selectorEquipo.replaceChildren();
    selectorEquipo.disabled = equiposDelCapitan.length === 0;
    equiposDelCapitan.forEach((equipo) => {
      const option = elementoTorneo(
        'option',
        '',
        `${equipo.nombre} (${equipo.integrantes.length + 1} players)`
      );
      option.value = equipo.id;
      selectorEquipo.append(option);
    });
    if (!equiposDelCapitan.length) {
      const option = elementoTorneo('option', '', 'Create a team before registering');
      option.value = '';
      selectorEquipo.append(option);
      selectorEquipo.disabled = true;
    }
  } catch (error) {
    mensajeInscripcion.textContent = error.message;
  }
}

async function inscribirEquipo(torneo) {
  if (!selectorEquipo.value) {
    mensajeInscripcion.textContent = 'Select a team to register.';
    return;
  }
  const equipo = equiposDelCapitan.find((item) => item.id === selectorEquipo.value);
  const minimo = torneo.tamanoMinimoEquipo || 4;
  if (!equipo || equipo.integrantes.length + 1 < minimo) {
    mensajeInscripcion.textContent =
      `This tournament requires at least ${minimo} players, including the captain.`;
    return;
  }
  try {
    await window.GuildstrikeApi.request(
      `/api/torneos/${encodeURIComponent(torneo.id)}/inscribir`,
      {
        method: 'POST',
        body: { usuarioId: usuarioTorneos.id, equipoId: selectorEquipo.value }
      }
    );
    mensajeInscripcion.textContent = 'Team registered.';
    await cargarTorneos();
  } catch (error) {
    mensajeInscripcion.textContent = error.message;
  }
}

async function cerrarInscripciones(torneoId) {
  try {
    const resultado = await window.GuildstrikeApi.request(
      `/api/torneos/${encodeURIComponent(torneoId)}/cerrar-inscripciones`,
      { method: 'POST', body: { usuarioId: usuarioTorneos.id } }
    );
    const avisos = resultado.notificaciones || [];
    const enviadas = avisos.filter((aviso) => aviso.estado === 'ENVIADA').length;
    const fallidas = avisos.filter((aviso) => aviso.estado === 'FALLIDA').length;
    mensajeCrearTorneo.textContent =
      `Registration closed. Discord: ${enviadas} sent, ${fallidas} failed.`;
    await cargarTorneos();
    if (window.GuildstrikeAdmin) await window.GuildstrikeAdmin.cargarRegistros();
  } catch (error) {
    mensajeCrearTorneo.textContent = error.message;
  }
}

if (!usuarioTorneos) {
  window.location.replace('./login.html');
} else {
  if (usuarioTorneos.rol === 'ADMINISTRADOR') {
    formularioTorneo.hidden = false;
    formularioTorneo.addEventListener('submit', async (event) => {
      event.preventDefault();
      const datos = new FormData(formularioTorneo);
      const nombre = datos.get('nombre');
      const tamanoMinimoEquipo = Number(datos.get('tamanoMinimoEquipo'));
      try {
        await window.GuildstrikeApi.request('/api/torneos', {
          method: 'POST',
          body: { usuarioId: usuarioTorneos.id, nombre, tamanoMinimoEquipo }
        });
        formularioTorneo.reset();
        mensajeCrearTorneo.textContent = 'Tournament created. All captains have been notified.';
        await cargarTorneos();
      } catch (error) {
        mensajeCrearTorneo.textContent = error.message;
      }
    });
  }
  if (usuarioTorneos.rol === 'CAPITAN') {
    herramientasInscripcion.hidden = false;
  }
  (async () => {
    if (usuarioTorneos.rol === 'CAPITAN') await cargarEquiposInscribibles();
    await cargarTorneos();
  })();
}

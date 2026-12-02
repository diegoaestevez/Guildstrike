const usuarioAjustesEquipo = window.GuildstrikeSession.read();
const listaRoster = document.querySelector('[data-roster-list]');
const mensajeAjustesEquipo = document.querySelector('[data-team-message]');
const botonDisolverEquipo = document.querySelector('[data-disband-team]');
const mensajeDisolverEquipo = document.querySelector('[data-disband-message]');
const enlaceAjustesSidebar = document.querySelector('[data-settings-sidebar-link]');
const formularioIdentidad = document.querySelector('[data-team-form]');
const campoNombreEquipo = formularioIdentidad.elements['team-name'];
const campoJuegoEquipo = formularioIdentidad.elements['team-game'];
const botonGuardarIdentidad = formularioIdentidad.querySelector('[type="submit"]');
const mensajeBloqueoIdentidad = document.querySelector('[data-identity-lock-message]');
let equipoActual = null;
let torneosDelEquipo = [];
let restriccionesEquipoCargadas = false;

function nodo(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function siglas(nombre) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase()).join('');
}

function campoDetalle(etiqueta, valor) {
  const bloque = nodo('div');
  bloque.append(nodo('dt', '', etiqueta), nodo('dd', '', valor));
  return bloque;
}

function botonEliminar(integrante) {
  const boton = nodo('button', 'remove-button');
  boton.type = 'button';
  boton.setAttribute('aria-label', `Remove ${integrante.nombre}`);
  const icono = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icono.setAttribute('viewBox', '0 0 24 24');
  icono.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5');
  icono.append(path);
  boton.append(icono);
  boton.addEventListener('click', () => quitarIntegrante(integrante.id));
  return boton;
}

function filaRoster(nombre, correo, rol, integrante) {
  const fila = nodo('article', `player-row${integrante ? '' : ' captain-row'}`);
  const avatar = nodo('span', `player-avatar${integrante ? '' : ' captain-avatar'}`, siglas(nombre));
  avatar.append(nodo('i'));
  fila.append(avatar);

  const detalles = nodo('div', 'player-details');
  detalles.append(nodo('strong', '', nombre), nodo('span', '', correo));
  fila.append(detalles, nodo('span', `player-role${integrante ? ' member-role' : ''}`, rol));
  fila.append(nodo('span', 'joined', integrante ? 'Player' : 'Team owner'));
  if (integrante) {
    fila.append(botonEliminar(integrante));
  } else {
    const owner = nodo('button', 'locked-action');
    owner.type = 'button';
    owner.disabled = true;
    owner.setAttribute('aria-label', 'The captain cannot be removed');
    owner.textContent = '—';
    fila.append(owner);
  }
  return fila;
}

function renderizarRoster(equipo) {
  listaRoster.replaceChildren();
  listaRoster.append(filaRoster(equipo.capitan.nombre, equipo.capitan.correo, 'Captain'));
  equipo.integrantes.forEach((integrante) => {
    listaRoster.append(filaRoster(integrante.nombre, integrante.correo, 'Member', integrante));
  });
  document.querySelector('[data-roster-count]').textContent = String(equipo.integrantes.length + 1);
  const tamanoActual = equipo.integrantes.length + 1;
  const tamanoObjetivo = equipo.tamanoEquipo || 9;
  document.querySelector('[data-roster-summary]').textContent = `${tamanoActual} / ${tamanoObjetivo} players`;
  const porcentaje = Math.min(100, Math.round((tamanoActual / tamanoObjetivo) * 100));
  document.querySelector('[data-roster-percent]').textContent = `${porcentaje}%`;
  document.querySelector('[data-roster-progress]').style.width = `${porcentaje}%`;
  document.querySelector('.status-card h2').textContent =
    tamanoActual >= 4 ? 'Competition ready' : 'Roster incomplete';
}

function actualizarBloqueoIdentidad() {
  const bloqueado = !restriccionesEquipoCargadas || torneosDelEquipo.length > 0;
  campoNombreEquipo.disabled = bloqueado;
  campoJuegoEquipo.disabled = bloqueado;
  botonGuardarIdentidad.disabled = bloqueado;
  if (!restriccionesEquipoCargadas) {
    mensajeBloqueoIdentidad.textContent =
      'Tournament registration could not be verified. Team identity remains locked until it can be checked.';
  } else if (torneosDelEquipo.length) {
    const nombresTorneos = torneosDelEquipo.map((torneo) => (
      `${torneo.nombre} (minimum ${torneo.tamanoMinimoEquipo || 4})`
    )).join(', ');
    mensajeBloqueoIdentidad.textContent =
      `Team name and game are locked while enrolled in: ${nombresTorneos}. Roster changes must respect each tournament's minimum.`;
  } else {
    mensajeBloqueoIdentidad.textContent = '';
  }
}

function renderizarEquipo(equipo) {
  equipoActual = equipo;
  const sigla = siglas(equipo.nombre);
  document.querySelector('.breadcrumbs span').textContent = equipo.nombre;
  document.querySelector('[data-team-name-heading]').textContent = equipo.nombre;
  document.querySelector('.team-identity .team-crest').textContent = sigla;
  document.querySelector('.team-identity > div > p:last-child').textContent =
    `Manage the ${equipo.juego || 'Valorant'} roster and team settings.`;
  campoNombreEquipo.value = equipo.nombre;
  campoJuegoEquipo.value = equipo.juego || 'Valorant';
  document.querySelector('.game-input-wrap .game-mark').textContent = siglas(equipo.juego || 'Valorant');
  document.querySelector('[data-team-captain]').textContent = equipo.capitan.nombre;
  document.querySelector('[data-team-game]').textContent = equipo.juego || 'Valorant';
  document.querySelector('[data-team-created]').textContent = new Date(equipo.creadoEn).toLocaleDateString();
  document.querySelector('[data-danger-team-name]').textContent = equipo.nombre;
  document.querySelector('[data-danger-team-name-dialog]').textContent = equipo.nombre;
  document.querySelector('.captain-badge').setAttribute('aria-label', `Captain access for ${equipo.nombre}`);
  document.title = `${equipo.nombre} Settings — Guildstrike`;
  enlaceAjustesSidebar.href = `./teamsettings.html?id=${encodeURIComponent(equipo.id)}`;
  actualizarBloqueoIdentidad();
  renderizarRoster(equipo);
}

function mostrarErrorAjustes(mensaje) {
  mensajeAjustesEquipo.textContent = mensaje;
}

async function recargarEquipo() {
  restriccionesEquipoCargadas = false;
  actualizarBloqueoIdentidad();
  try {
    const [resultadoEquipos, resultadoTorneos] = await Promise.all([
      window.GuildstrikeApi.request(
        `/api/equipos?usuarioId=${encodeURIComponent(usuarioAjustesEquipo.id)}`
      ),
      window.GuildstrikeApi.request('/api/torneos')
    ]);
    const idSolicitado = new URLSearchParams(window.location.search).get('id');
    const equiposLiderados = resultadoEquipos.equipos.filter(
      (equipo) => equipo.capitan.id === usuarioAjustesEquipo.id
    );
    equipoActual = equiposLiderados.find((equipo) => equipo.id === idSolicitado) || equiposLiderados[0];
    if (!equipoActual) throw new Error('You do not have a team to manage yet.');
    torneosDelEquipo = resultadoTorneos.torneos.filter((torneo) => (
      torneo.estado !== 'FINALIZADO'
        && torneo.equipos.some((equipo) => equipo.id === equipoActual.id)
    ));
    restriccionesEquipoCargadas = true;
    renderizarEquipo(equipoActual);
  } catch (error) {
    actualizarBloqueoIdentidad();
    throw error;
  }
}

async function quitarIntegrante(integranteId) {
  if (!equipoActual) return;
  const integrante = equipoActual.integrantes.find((item) => item.id === integranteId);
  if (!integrante || !window.confirm(`Remove ${integrante.nombre} from ${equipoActual.nombre}?`)) return;
  try {
    mostrarErrorAjustes('');
    const resultado = await window.GuildstrikeApi.request(
      `/api/equipos/${encodeURIComponent(equipoActual.id)}/integrantes/${encodeURIComponent(integranteId)}?usuarioId=${encodeURIComponent(usuarioAjustesEquipo.id)}`,
      { method: 'DELETE' }
    );
    renderizarEquipo(resultado.equipo);
  } catch (error) {
    mostrarErrorAjustes(error.message);
  }
}

if (!usuarioAjustesEquipo || usuarioAjustesEquipo.rol !== 'CAPITAN') {
  window.location.replace('./login.html');
} else {
  const inicialesUsuario = siglas(usuarioAjustesEquipo.nombre);
  const avatarUsuario = document.querySelector('[data-settings-avatar]');
  avatarUsuario.insertBefore(document.createTextNode(inicialesUsuario), avatarUsuario.firstChild);
  avatarUsuario.setAttribute('aria-label', `${usuarioAjustesEquipo.nombre}, Team Captain`);
  document.querySelector('[data-settings-user-name]').textContent = usuarioAjustesEquipo.nombre;
  document.querySelector('[data-settings-user-role]').textContent = 'Team Captain';
  document.querySelector('[data-settings-logout]').addEventListener('click', () => {
    window.GuildstrikeSession.logout();
  });
  listaRoster.replaceChildren();
  formularioIdentidad.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const resultado = await window.GuildstrikeApi.request(
        `/api/equipos/${encodeURIComponent(equipoActual.id)}`,
        {
          method: 'PATCH',
          body: {
            usuarioId: usuarioAjustesEquipo.id,
            nombre: campoNombreEquipo.value,
            juego: campoJuegoEquipo.value
          }
        }
      );
      renderizarEquipo(resultado.equipo);
      mostrarErrorAjustes('Team identity saved.');
    } catch (error) {
      mostrarErrorAjustes(error.message);
    }
  });

  document.querySelector('[data-add-member-form]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const formulario = event.currentTarget;
    try {
      await window.GuildstrikeApi.request(
        `/api/equipos/${encodeURIComponent(equipoActual.id)}/integrantes`,
        {
          method: 'POST',
          body: {
            usuarioId: usuarioAjustesEquipo.id,
            correo: formulario.elements.correo.value
          }
        }
      );
      formulario.reset();
      mostrarErrorAjustes('Invitation sent. The player will join the roster after accepting it.');
    } catch (error) {
      mostrarErrorAjustes(error.message);
    }
  });

  botonDisolverEquipo.addEventListener('click', async () => {
    if (!equipoActual) return;
    botonDisolverEquipo.disabled = true;
    botonDisolverEquipo.textContent = 'Deleting...';
    mensajeDisolverEquipo.textContent = '';
    try {
      await window.GuildstrikeApi.request(
        `/api/equipos/${encodeURIComponent(equipoActual.id)}?usuarioId=${encodeURIComponent(usuarioAjustesEquipo.id)}`,
        { method: 'DELETE' }
      );
      window.location.replace('./team.html');
    } catch (error) {
      mensajeDisolverEquipo.textContent = error.message;
      botonDisolverEquipo.disabled = false;
      botonDisolverEquipo.textContent = 'Disband team';
    }
  });

  recargarEquipo().catch((error) => mostrarErrorAjustes(error.message));
  window.addEventListener('guildstrike:team-updated', (event) => {
    if (!equipoActual || event.detail.teamId === equipoActual.id) {
      recargarEquipo().catch((error) => mostrarErrorAjustes(error.message));
    }
  });
}

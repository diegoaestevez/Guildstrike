const usuarioEquipos = window.GuildstrikeSession.read();
const gridEquipos = document.querySelector('[data-team-grid]');
const formularioEquipo = document.querySelector('[data-create-team-form]');
const mensajeEquipo = document.querySelector('[data-team-message]');
const estadoCreacionEquipo = document.querySelector('[data-team-create-status]');
const botonCrearEquipo = document.querySelector('[data-create-team-trigger]');
const enlaceAjustesEquipo = document.querySelector('[data-team-settings]');

function actualizarPerfilEquipo() {
  if (!usuarioEquipos) return;
  const iniciales = inicialesEquipo(usuarioEquipos.nombre);
  const avatar = document.querySelector('[data-team-avatar]');
  avatar.insertBefore(document.createTextNode(iniciales), avatar.firstChild);
  avatar.setAttribute('aria-label', `${usuarioEquipos.nombre}, ${usuarioEquipos.rol}`);
  document.querySelector('[data-team-user-name]').textContent = usuarioEquipos.nombre;
  document.querySelector('[data-team-user-role]').textContent = usuarioEquipos.rol.replace('_', ' ');
  enlaceAjustesEquipo.hidden = usuarioEquipos.rol !== 'CAPITAN';
  document.querySelector('[data-team-logout]').addEventListener('click', () => {
    window.GuildstrikeSession.logout();
  });
}

function elementoEquipo(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function inicialesEquipo(nombre) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase()).join('');
}

function renderizarEquipo(equipo, indice) {
  const colores = ['orange', 'purple', 'blue', 'green', 'rose', 'gold'];
  const color = colores[indice % colores.length];
  const card = elementoEquipo('article', 'team-card captain-card');
  const esCapitan = equipo.capitan.id === usuarioEquipos.id;
  card.append(elementoEquipo('div', `card-accent ${color}`));

  const top = elementoEquipo('div', 'card-top');
  top.append(elementoEquipo('div', `team-crest crest-${color}`, inicialesEquipo(equipo.nombre)));
  top.append(elementoEquipo('span', `role ${esCapitan ? 'captain' : 'member'}`, esCapitan ? 'Captain' : 'Member'));
  card.append(top);

  card.append(elementoEquipo('p', 'team-label', esCapitan ? 'Team you captain' : 'Team you play on'));
  card.append(elementoEquipo('h2', '', equipo.nombre));

  const gameRow = elementoEquipo('div', 'game-row');
  const game = equipo.juego || 'Valorant';
  const gameClasses = {
    Valorant: 'valorant',
    'Apex Legends': 'apex',
    'Rocket League': 'rocket',
    'Counter-Strike 2': 'cs',
    'Rainbow Six Siege': 'siege',
    Fortnite: 'fortnite'
  };
  gameRow.append(elementoEquipo('span', `game-mark ${gameClasses[game] || 'valorant'}`, inicialesEquipo(game)));
  const gameName = elementoEquipo('div');
  gameName.append(elementoEquipo('small', '', 'Enrolled game'));
  gameName.append(elementoEquipo('strong', '', game));
  gameRow.append(gameName);
  const tamanoActual = equipo.integrantes.length + 1;
  const tamanoObjetivo = equipo.tamanoEquipo || 9;
  gameRow.append(elementoEquipo('span', 'format', `${tamanoActual}/${tamanoObjetivo} players`));
  card.append(gameRow);

  const roster = elementoEquipo('ul', 'team-roster-list');
  roster.append(elementoEquipo('li', '', `${equipo.capitan.nombre} · Captain`));
  equipo.integrantes.forEach((integrante) => {
    roster.append(elementoEquipo('li', '', `${integrante.nombre}${integrante.correo.toLowerCase() === usuarioEquipos.correo.toLowerCase() ? ' · You' : ''}`));
  });
  card.append(roster);

  const footer = elementoEquipo('div', 'card-footer');
  const members = elementoEquipo('div', 'members');
  equipo.integrantes.slice(0, 4).forEach((integrante) => {
    members.append(elementoEquipo('span', '', inicialesEquipo(integrante.nombre)));
  });
  if (equipo.integrantes.length > 4) {
    members.append(elementoEquipo('span', '', `+${equipo.integrantes.length - 4}`));
  }
  footer.append(members);

  if (esCapitan) {
    const settings = elementoEquipo('a');
    settings.href = `./teamsettings.html?id=${encodeURIComponent(equipo.id)}`;
    settings.setAttribute('aria-label', `Open ${equipo.nombre} team settings`);
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrow.setAttribute('viewBox', '0 0 24 24');
    arrow.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'm9 18 6-6-6-6');
    arrow.append(path);
    settings.append(arrow);
    footer.append(settings);
  } else {
    footer.append(elementoEquipo('span', 'member-card-note', 'Roster member'));
  }
  card.append(footer);
  return card;
}

function mostrarMensajeEquipos(mensaje) {
  mensajeEquipo.textContent = mensaje;
}

async function cargarEquipos() {
  gridEquipos.replaceChildren();
  try {
    const url = `/api/equipos?usuarioId=${encodeURIComponent(usuarioEquipos.id)}`;
    const resultado = await window.GuildstrikeApi.request(url);
    gridEquipos.hidden = false;
    const equipos = resultado.equipos;
    const equiposLiderados = equipos.filter((equipo) => equipo.capitan.id === usuarioEquipos.id);
    formularioEquipo.hidden = true;
    botonCrearEquipo.hidden = usuarioEquipos.rol !== 'CAPITAN';
    enlaceAjustesEquipo.hidden = equiposLiderados.length === 0;
    if (equiposLiderados.length) {
      enlaceAjustesEquipo.href = `./teamsettings.html?id=${encodeURIComponent(equiposLiderados[0].id)}`;
    }
    if (usuarioEquipos.rol === 'CAPITAN') {
      estadoCreacionEquipo.textContent = equiposLiderados.length
        ? 'Create another team and invite registered players to join its roster.'
        : 'Create a team and invite registered players to join its roster.';
    } else {
      estadoCreacionEquipo.textContent = 'Only captains can create teams.';
    }
    document.querySelector('[data-team-count]').textContent = String(equipos.length);
    document.querySelector('[data-owned-count]').textContent = String(
      equiposLiderados.length
    );
    document.querySelector('[data-member-count]').textContent = String(
      equipos.reduce((total, equipo) => total + equipo.integrantes.length, 0)
    );

    if (!equipos.length) {
      gridEquipos.append(elementoEquipo(
        'p',
        'empty-state',
        usuarioEquipos.rol === 'CAPITAN'
          ? 'No teams yet. Create your first roster above.'
          : 'No teams are linked to your account yet.'
      ));
      return;
    }
    equipos.forEach((equipo, indice) => gridEquipos.append(renderizarEquipo(equipo, indice)));
  } catch (error) {
    gridEquipos.hidden = false;
    estadoCreacionEquipo.textContent = error.message;
    mostrarMensajeEquipos(error.message);
    gridEquipos.append(elementoEquipo('p', 'empty-state', 'Teams could not be loaded.'));
  }
}

if (!usuarioEquipos) {
  window.location.replace('./login.html');
} else {
  botonCrearEquipo.addEventListener('click', () => {
    formularioEquipo.hidden = false;
    formularioEquipo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    formularioEquipo.elements.nombre.focus();
  });
  if (usuarioEquipos.rol !== 'CAPITAN') {
    formularioEquipo.hidden = true;
  } else {
    formularioEquipo.addEventListener('submit', async (event) => {
      event.preventDefault();
      const datos = new FormData(formularioEquipo);
      const invitados = String(datos.get('invitados') || '')
        .split(/\r?\n/)
        .map((linea) => linea.trim())
        .filter(Boolean)
        .map((correo) => correo.toLowerCase());

      const tamanoEquipo = Number(datos.get('tamanoEquipo'));
      if (invitados.some((correo) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))) {
        mostrarMensajeEquipos('Enter one registered account email per line.');
        return;
      }
      if (invitados.length !== tamanoEquipo - 1) {
        mostrarMensajeEquipos(`For a ${tamanoEquipo}-person team, enter exactly ${tamanoEquipo - 1} players in addition to the captain.`);
        return;
      }

      try {
        mostrarMensajeEquipos('');
        const resultado = await window.GuildstrikeApi.request('/api/equipos', {
          method: 'POST',
          body: {
            usuarioId: usuarioEquipos.id,
            nombre: datos.get('nombre'),
            juego: String(datos.get('juego') || '').trim(),
            tamanoEquipo,
            invitados
          }
        });
        formularioEquipo.reset();
        formularioEquipo.hidden = true;
        await cargarEquipos();
        estadoCreacionEquipo.textContent =
          `Team created. ${resultado.invitacionesEnviadas} invitation(s) were sent to registered accounts.`;
      } catch (error) {
        mostrarMensajeEquipos(error.message);
      }
    });
  }
  actualizarPerfilEquipo();
  cargarEquipos();
  window.addEventListener('guildstrike:team-updated', () => {
    cargarEquipos();
  });
}

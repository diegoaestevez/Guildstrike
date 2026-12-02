const usuarioActivo = window.GuildstrikeSession.read();

function elementoDashboard(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

async function cargarTorneosDashboard() {
  const contenedor = document.querySelector('[data-dashboard-tournaments]');
  const contador = document.querySelector('[data-dashboard-tournament-count]');
  const colores = ['', 'purple', 'blue', 'green', 'rose', 'gold'];
  contenedor.replaceChildren();

  try {
    const resultado = await window.GuildstrikeApi.request('/api/torneos');
    const torneos = resultado.torneos || [];
    contenedor.hidden = false;
    contador.textContent = String(torneos.length);
    if (!torneos.length) {
      contenedor.append(elementoDashboard('p', 'empty-state', 'No tournaments have been created yet.'));
      return;
    }

    torneos.forEach((torneo, indice) => {
      const card = elementoDashboard('article', `tournament-card${torneo.rondas.length ? ' featured' : ''}`);
      card.append(elementoDashboard('div', `card-accent ${colores[indice % colores.length]}`));
      const top = elementoDashboard('div', 'card-top');
      top.append(elementoDashboard('div', 'game-icon valorant', 'GS'));
      const estado = torneo.estado === 'ACTIVO'
        ? ['upcoming', 'Registration open']
        : torneo.estado === 'FINALIZADO'
          ? ['check-in', 'Completed']
          : ['live', 'In progress'];
      top.append(elementoDashboard('span', `status ${estado[0]}`, estado[1]));
      card.append(top);
      card.append(
        elementoDashboard('div', 'game-label', 'Guildstrike · Single elimination'),
        elementoDashboard('h3', '', torneo.nombre)
      );

      const ronda = elementoDashboard('div', 'bracket-row');
      ronda.append(
        elementoDashboard('span', '', torneo.rondas.length ? 'Bracket rounds' : 'Registration'),
        elementoDashboard('strong', '', torneo.rondas.length ? String(torneo.rondas.length) : torneo.estado.replace('_', ' '))
      );
      card.append(ronda);

      const footer = elementoDashboard('div', 'card-footer');
      const equipos = elementoDashboard('div', 'prize');
      equipos.append(elementoDashboard('span', '', 'Registered teams'));
      equipos.append(elementoDashboard('strong', '', String(torneo.equipos.length)));
      const fecha = elementoDashboard('div', 'placement');
      fecha.append(elementoDashboard('span', '', 'Created'));
      fecha.append(elementoDashboard('strong', '', new Date(torneo.creadoEn).toLocaleDateString()));
      footer.append(equipos, fecha);

      const link = elementoDashboard('a');
      link.href = `./bracket.html?id=${encodeURIComponent(torneo.id)}`;
      link.setAttribute('aria-label', `Open ${torneo.nombre}`);
      const icono = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icono.setAttribute('viewBox', '0 0 24 24');
      icono.setAttribute('aria-hidden', 'true');
      const flecha = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      flecha.setAttribute('d', 'm9 5 7 7-7 7');
      icono.append(flecha);
      link.append(icono);
      footer.append(link);
      card.append(footer);
      contenedor.append(card);
    });
  } catch (error) {
    contenedor.hidden = false;
    contador.textContent = '0';
    contenedor.append(elementoDashboard('p', 'empty-state', error.message));
  }
}

if (!usuarioActivo) {
  window.location.replace('./login.html');
} else {
  const configuracionRoles = {
    CAPITAN: {
      etiqueta: 'Team Captain',
      resumen: 'Captain overview',
      titulo: 'Dashboard · Captain',
      accion: 'Manage Teams',
      destino: './team.html',
      mostrarPartido: true
    },
    ARBITRO: {
      etiqueta: 'Referee',
      resumen: 'Arbitration overview',
      titulo: 'Dashboard · Referee',
      accion: 'Review Matches',
      destino: './history.html',
      mostrarPartido: true
    },
    ADMINISTRADOR: {
      etiqueta: 'Administrator',
      resumen: 'Administration overview',
      titulo: 'Dashboard · Administrator',
      accion: 'Manage Tournaments',
      destino: './tournament.html',
      mostrarPartido: true
    }
  };
  const configuracion = configuracionRoles[usuarioActivo.rol];

  if (!configuracion) {
    window.GuildstrikeSession.clear();
    window.location.replace('./login.html');
  } else {
    const nombre = usuarioActivo.nombre.trim();
    const iniciales = nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((parte) => parte.charAt(0).toUpperCase())
      .join('');

    document.title = `${configuracion.titulo} — Guildstrike`;
    document.querySelectorAll('[data-user-name]').forEach((elemento) => {
      elemento.textContent = nombre;
    });
    document.querySelector('[data-user-role]').textContent = configuracion.etiqueta;
    document.querySelectorAll('[data-role-summary]').forEach((elemento) => {
      elemento.textContent = configuracion.resumen;
    });
    const avatar = document.querySelector('[data-user-avatar]');
    avatar.insertBefore(document.createTextNode(iniciales), avatar.firstChild);
    avatar.setAttribute('aria-label', `${nombre}, ${configuracion.etiqueta}`);

    const accionPrincipal = document.querySelector('[data-role-action]');
    accionPrincipal.href = configuracion.destino;
    accionPrincipal.querySelector('[data-role-action-label]').textContent = configuracion.accion;

    if (!configuracion.mostrarPartido) {
      const partido = document.querySelector('.next-match');
      partido.hidden = true;
      partido.style.display = 'none';
    }

    document.querySelector('[data-logout]').addEventListener('click', () => {
      window.GuildstrikeSession.logout();
    });
    cargarTorneosDashboard();
    window.GuildstrikePartidas.loadDashboard();
  }
}

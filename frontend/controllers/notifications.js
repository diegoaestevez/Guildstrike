const usuarioNotificaciones = window.GuildstrikeSession.read();
const botonesNotificaciones = document.querySelectorAll('[data-notification-toggle]');

if (usuarioNotificaciones && botonesNotificaciones.length) {
  const dialogoNotificaciones = document.createElement('dialog');
  dialogoNotificaciones.className = 'notification-dialog';
  dialogoNotificaciones.setAttribute('aria-labelledby', 'notification-dialog-title');
  dialogoNotificaciones.innerHTML = `
    <header class="notification-dialog-header">
      <div>
        <p class="eyebrow">Guildstrike updates</p>
        <h2 id="notification-dialog-title">Notifications</h2>
      </div>
      <button class="notification-dialog-close" type="button" data-notification-close aria-label="Close notifications">×</button>
    </header>
    <p class="notification-dialog-error" data-notification-error role="status" aria-live="polite"></p>
    <div class="notification-dialog-list" data-notification-list>
      <p class="notification-dialog-empty">Loading notifications…</p>
    </div>
  `;
  document.body.append(dialogoNotificaciones);

  const listaNotificaciones = dialogoNotificaciones.querySelector('[data-notification-list]');

  function elementoNotificacion(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto !== undefined) elemento.textContent = texto;
    return elemento;
  }

  function actualizarIndicadores(noLeidas) {
    botonesNotificaciones.forEach((boton) => {
      const punto = boton.querySelector('span');
      if (punto) punto.hidden = noLeidas === 0;
      boton.setAttribute(
        'aria-label',
        noLeidas ? `Notifications, ${noLeidas} unread` : 'Notifications'
      );
    });
  }

  function agregarAccion(notificacion, texto, accion, clase) {
    const boton = elementoNotificacion('button', `notification-action${clase ? ` ${clase}` : ''}`, texto);
    boton.type = 'button';
    boton.addEventListener('click', async () => {
      boton.disabled = true;
      try {
        dialogoNotificaciones.querySelector('[data-notification-error]').textContent = '';
        await window.GuildstrikeApi.request(
          `/api/notificaciones/${encodeURIComponent(notificacion.id)}/${accion}`,
          { method: 'POST', body: { usuarioId: usuarioNotificaciones.id } }
        );
        if (accion === 'aceptar' && notificacion.equipo) {
          window.dispatchEvent(new CustomEvent('guildstrike:team-updated', {
            detail: { teamId: notificacion.equipo.id }
          }));
        }
        await cargarNotificaciones();
      } catch (error) {
        boton.disabled = false;
        dialogoNotificaciones.querySelector('[data-notification-error]').textContent = error.message;
      }
    });
    return boton;
  }

  function renderizarNotificacion(notificacion) {
    const tarjeta = elementoNotificacion(
      'article',
      `notification-item${notificacion.leida ? '' : ' is-unread'}`
    );
    const tipo = notificacion.tipo.replaceAll('_', ' ').toLowerCase();
    const fecha = new Date(notificacion.creadaEn);
    tarjeta.append(
      elementoNotificacion('span', 'notification-item-type', tipo),
      elementoNotificacion('time', 'notification-item-date', fecha.toLocaleString()),
      elementoNotificacion('h3', '', notificacion.titulo),
      elementoNotificacion('p', '', notificacion.contenido)
    );

    const acciones = elementoNotificacion('div', 'notification-item-actions');
    if (notificacion.tipo === 'INVITACION_EQUIPO' && notificacion.estado === 'PENDIENTE') {
      acciones.append(
        agregarAccion(notificacion, 'Accept invitation', 'aceptar', 'is-primary'),
        agregarAccion(notificacion, 'Decline', 'rechazar', '')
      );
    } else if (!notificacion.leida) {
      acciones.append(agregarAccion(notificacion, 'Mark as read', 'leida', ''));
    } else if (notificacion.estado === 'ACEPTADA') {
      acciones.append(elementoNotificacion('span', 'notification-result', 'Invitation accepted'));
    } else if (notificacion.estado === 'RECHAZADA') {
      acciones.append(elementoNotificacion('span', 'notification-result', 'Invitation declined'));
    }
    if (acciones.childElementCount) tarjeta.append(acciones);
    return tarjeta;
  }

  async function cargarNotificaciones() {
    dialogoNotificaciones.querySelector('[data-notification-error]').textContent = '';
    listaNotificaciones.replaceChildren(
      elementoNotificacion('p', 'notification-dialog-empty', 'Loading notifications…')
    );
    try {
      const resultado = await window.GuildstrikeApi.request(
        `/api/notificaciones?usuarioId=${encodeURIComponent(usuarioNotificaciones.id)}`
      );
      listaNotificaciones.replaceChildren();
      actualizarIndicadores(resultado.noLeidas);
      if (!resultado.notificaciones.length) {
        listaNotificaciones.append(
          elementoNotificacion('p', 'notification-dialog-empty', 'You are all caught up.')
        );
        return;
      }
      resultado.notificaciones.forEach((notificacion) => {
        listaNotificaciones.append(renderizarNotificacion(notificacion));
      });
    } catch (error) {
      listaNotificaciones.replaceChildren(
        elementoNotificacion('p', 'notification-dialog-error', error.message)
      );
    }
  }

  dialogoNotificaciones.querySelector('[data-notification-close]').addEventListener('click', () => {
    dialogoNotificaciones.close();
  });
  dialogoNotificaciones.addEventListener('click', (event) => {
    if (event.target === dialogoNotificaciones) dialogoNotificaciones.close();
  });
  botonesNotificaciones.forEach((boton) => {
    boton.setAttribute('aria-haspopup', 'dialog');
    boton.setAttribute('aria-expanded', 'false');
    boton.addEventListener('click', () => {
      dialogoNotificaciones.showModal();
      botonesNotificaciones.forEach((item) => item.setAttribute('aria-expanded', 'true'));
      cargarNotificaciones();
    });
  });
  dialogoNotificaciones.addEventListener('close', () => {
    botonesNotificaciones.forEach((item) => item.setAttribute('aria-expanded', 'false'));
  });
  cargarNotificaciones().catch((error) => console.error('Could not load notification count.', error));
}

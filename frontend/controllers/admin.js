(function () {
  const usuarioAdmin = window.GuildstrikeSession.read();
  const panel = document.querySelector('[data-admin-panel]');
  if (!panel) return;
  if (!usuarioAdmin) {
    window.location.replace('./login.html');
    return;
  }
  document.querySelectorAll('[data-user-name]').forEach((nodo) => {
    nodo.textContent = usuarioAdmin.nombre;
  });
  document.querySelectorAll('[data-user-role]').forEach((nodo) => {
    nodo.textContent = usuarioAdmin.rol;
  });
  const avatar = document.querySelector('[data-user-avatar]');
  const iniciales = usuarioAdmin.nombre.split(/\s+/).slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase()).join('');
  avatar.insertBefore(document.createTextNode(iniciales), avatar.firstChild);
  document.querySelector('[data-logout]').addEventListener('click', () => {
    window.GuildstrikeSession.logout();
  });
  if (usuarioAdmin.rol !== 'ADMINISTRADOR') return;

  const formulario = document.querySelector('[data-admin-config-form]');
  const mensajeConfiguracion = document.querySelector('[data-admin-config-message]');
  const listaBitacora = document.querySelector('[data-admin-bitacora]');
  const listaNotificaciones = document.querySelector('[data-admin-notificaciones]');

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function mostrarConfiguracion(configuracion) {
    formulario.elements.namedItem('limiteEvidenciaMinutos').value =
      configuracion.limiteEvidenciaMinutos;
    formulario.elements.namedItem('tamanoMaximoEvidenciaBytes').value =
      configuracion.tamanoMaximoEvidenciaBytes;
    formulario.querySelectorAll('[name="formatosEvidencia"]').forEach((checkbox) => {
      checkbox.checked = configuracion.formatosEvidencia.includes(checkbox.value);
    });
  }

  async function cargarConfiguracion() {
    const resultado = await window.GuildstrikeApi.request(
      `/api/admin/configuracion?usuarioId=${encodeURIComponent(usuarioAdmin.id)}`
    );
    mostrarConfiguracion(resultado.configuracion);
  }

  async function cargarBitacora() {
    listaBitacora.replaceChildren();
    const resultado = await window.GuildstrikeApi.request(
      `/api/admin/bitacora?usuarioId=${encodeURIComponent(usuarioAdmin.id)}`
    );
    if (!resultado.registros.length) {
      listaBitacora.append(elemento('p', 'admin-record-empty', 'No administrative activity recorded yet.'));
      return;
    }
    resultado.registros.forEach((registro) => {
      const card = elemento('article', 'admin-record');
      const actor = registro.administrador ? registro.administrador.nombre : 'System';
      card.append(
        elemento('div', 'admin-record-topline', `${registro.tipo} · ${actor}`),
        elemento('p', '', new Date(registro.fecha).toLocaleString()),
        elemento('p', '', JSON.stringify(registro.datos))
      );
      listaBitacora.append(card);
    });
  }

  async function reintentarNotificacion(id, boton) {
    boton.disabled = true;
    try {
      const resultado = await window.GuildstrikeApi.request(
        `/api/admin/notificaciones/${encodeURIComponent(id)}/reintentar`,
        { method: 'POST', body: { usuarioId: usuarioAdmin.id } }
      );
      await cargarNotificaciones();
      await cargarBitacora();
      mensajeConfiguracion.textContent =
        `Retry result: ${resultado.notificacion.estado} (${resultado.notificacion.intentos} attempt(s)).`;
    } catch (error) {
      boton.disabled = false;
      const mensaje = elemento('p', 'admin-record-empty', error.message);
      boton.after(mensaje);
    }
  }

  async function cargarNotificaciones() {
    listaNotificaciones.replaceChildren();
    const resultado = await window.GuildstrikeApi.request(
      `/api/admin/notificaciones?usuarioId=${encodeURIComponent(usuarioAdmin.id)}`
    );
    if (!resultado.notificaciones.length) {
      listaNotificaciones.append(elemento('p', 'admin-record-empty', 'No match notifications have been created yet.'));
      return;
    }
    resultado.notificaciones.forEach((notificacion) => {
      const card = elemento('article', 'admin-record');
      const torneo = notificacion.torneo ? notificacion.torneo.nombre : 'Tournament';
      card.append(
        elemento(
          'div',
          'admin-record-topline',
          `${torneo} · Match ${String(notificacion.partidaId).split('-').slice(-2).join('-')}`
        ),
        elemento('p', 'notification-status', `${notificacion.estado} · ${notificacion.intentos} attempt(s)`),
        elemento('p', '', notificacion.contenido)
      );
      notificacion.fallos.forEach((fallo) => {
        card.append(elemento('p', '', `${new Date(fallo.fecha).toLocaleString()}: ${fallo.mensaje}`));
      });
      if (notificacion.estado !== 'ENVIADA') {
        const boton = elemento('button', 'notification-retry', 'Retry Discord delivery');
        boton.type = 'button';
        boton.addEventListener('click', () => reintentarNotificacion(notificacion.id, boton));
        card.append(boton);
      }
      listaNotificaciones.append(card);
    });
  }

  async function cargarRegistros() {
    try {
      await Promise.all([cargarBitacora(), cargarNotificaciones()]);
    } catch (error) {
      listaBitacora.replaceChildren(elemento('p', 'admin-record-empty', error.message));
      listaNotificaciones.replaceChildren(elemento('p', 'admin-record-empty', error.message));
    }
  }

  formulario.addEventListener('submit', async (event) => {
    event.preventDefault();
    mensajeConfiguracion.textContent = '';
    const datos = new FormData(formulario);
    const configuracion = {
      limiteEvidenciaMinutos: Number(datos.get('limiteEvidenciaMinutos')),
      tamanoMaximoEvidenciaBytes: Number(datos.get('tamanoMaximoEvidenciaBytes')),
      formatosEvidencia: datos.getAll('formatosEvidencia')
    };
    try {
      const resultado = await window.GuildstrikeApi.request('/api/admin/configuracion', {
        method: 'PUT',
        body: { usuarioId: usuarioAdmin.id, configuracion }
      });
      mostrarConfiguracion(resultado.configuracion);
      mensajeConfiguracion.textContent = 'Configuration saved to MongoDB Atlas.';
      await cargarBitacora();
    } catch (error) {
      mensajeConfiguracion.textContent = error.message;
    }
  });

  panel.hidden = false;
  window.GuildstrikeAdmin = { cargarNotificaciones, cargarRegistros };
  cargarConfiguracion().catch((error) => {
    mensajeConfiguracion.textContent = error.message;
  });
  cargarRegistros();
})();

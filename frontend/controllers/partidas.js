(function () {
  const usuario = window.GuildstrikeSession.read();
  const estadosActivos = ['PROGRAMADA', 'EN_CURSO', 'CONGELADA'];

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function equipoCapitan(match) {
    if (!usuario || usuario.rol !== 'CAPITAN') return null;
    return match.equipos.find((equipo) => equipo.capitan && equipo.capitan.id === usuario.id) || null;
  }

  function botonAccion(texto, accion) {
    const boton = elemento('button', 'match-action-button', texto);
    boton.type = 'button';
    boton.addEventListener('click', async () => {
      boton.disabled = true;
      try {
        await accion();
      } catch (error) {
        let mensaje = boton.parentElement.querySelector('[data-action-error]');
        if (!mensaje) {
          mensaje = elemento('p', 'match-action-message');
          mensaje.dataset.actionError = 'true';
          boton.after(mensaje);
        }
        mensaje.textContent = error.message;
      } finally {
        boton.disabled = false;
      }
    });
    return boton;
  }

  function campo(etiqueta, type, name, opciones) {
    const wrapper = elemento('label', 'match-form-field');
    wrapper.append(elemento('span', '', etiqueta));
    const input = elemento(type === 'textarea' ? 'textarea' : 'input');
    input.name = name;
    if (type !== 'textarea') input.type = type;
    Object.entries(opciones || {}).forEach(([key, value]) => input.setAttribute(key, value));
    wrapper.append(input);
    return wrapper;
  }

  function marcadorTexto(match) {
    if (!match.marcadoresReportados.length) return 'No scores reported';
    return match.marcadoresReportados.map((reporte) => (
      `${reporte.equipo.nombre}: ${reporte.marcadorPropio} — ${reporte.marcadorRival}`
    )).join(' · ');
  }

  function agregarFormulario(contenedor, titulo, campos, etiquetaBoton, enviar, alActualizar) {
    const formulario = elemento('form', 'match-action-form');
    formulario.append(elemento('strong', '', titulo));
    campos.forEach((item) => formulario.append(item));
    const submit = elemento('button', 'match-action-button primary', etiquetaBoton);
    submit.type = 'submit';
    const mensaje = elemento('p', 'match-action-message');
    mensaje.setAttribute('aria-live', 'polite');
    formulario.append(submit, mensaje);
    formulario.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      mensaje.textContent = '';
      try {
        await enviar(new FormData(formulario));
        mensaje.textContent = 'Saved.';
        await alActualizar();
      } catch (error) {
        mensaje.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
    contenedor.append(formulario);
  }

  async function post(match, suffix, body) {
    return window.GuildstrikeApi.request(`/api/partidas/${encodeURIComponent(match.id)}/${suffix}`, {
      method: 'POST',
      body: { usuarioId: usuario.id, ...body }
    });
  }

  function agregarAccionesCapitan(contenedor, match, equipo, alActualizar) {
    const terminado = ['FINALIZADA', 'AUDITADA', 'CONGELADA'].includes(match.estado);
    const yaReporto = match.marcadoresReportados.some((reporte) => reporte.capitan.id === usuario.id);

    if (match.estado === 'PROGRAMADA') {
      contenedor.append(botonAccion('Start match', async () => {
        await post(match, 'iniciar', {});
        await alActualizar();
      }));
    }
    if (!match.fechaFin && ['PROGRAMADA', 'EN_CURSO'].includes(match.estado)) {
      contenedor.append(botonAccion('Finish game', async () => {
        await post(match, 'finalizar', {});
        await alActualizar();
      }));
    }
    if (match.fechaFin && !terminado) {
      const archivo = elemento('input', 'match-file');
      archivo.type = 'file';
      archivo.accept = 'image/png,image/jpeg';
      archivo.setAttribute('aria-label', 'Evidence image');
      contenedor.append(archivo);
      contenedor.append(botonAccion('Upload evidence', async () => {
        const file = archivo.files[0];
        if (!file) throw new Error('Choose a PNG or JPG image first.');
        if (file.size > 5 * 1024 * 1024) throw new Error('Evidence files must be 5 MB or smaller.');
        if (!['image/png', 'image/jpeg'].includes(file.type)) {
          throw new Error('Evidence must be a PNG or JPG image.');
        }
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('The evidence file could not be read.'));
          reader.readAsDataURL(file);
        });
        await post(match, 'evidencias', {
          nombre: file.name,
          tipo: file.type,
          tamanoBytes: file.size,
          contenido: String(dataUrl).split(',')[1]
        });
        await alActualizar();
      }));
    }
    if (!terminado && !yaReporto) {
      agregarFormulario(
        contenedor,
        `Report score for ${equipo.nombre}`,
        [
          campo('Your score', 'number', 'marcadorPropio', { min: '0', step: '1', required: '' }),
          campo('Opponent score', 'number', 'marcadorRival', { min: '0', step: '1', required: '' })
        ],
        'Submit result',
        (formData) => post(match, 'resultado', {
          marcadorPropio: Number(formData.get('marcadorPropio')),
          marcadorRival: Number(formData.get('marcadorRival'))
        }),
        alActualizar
      );
    }
    if (!terminado && !match.disputa) {
      agregarFormulario(
        contenedor,
        'Open a dispute',
        [campo('Reason', 'textarea', 'motivo', { required: '' })],
        'Open dispute',
        (formData) => post(match, 'disputa', { motivo: formData.get('motivo') }),
        alActualizar
      );
    }
  }

  function agregarAccionesArbitro(contenedor, match, alActualizar) {
    if (!match.disputa || match.disputa.estado !== 'ABIERTO') return;
    const winner = elemento('label', 'match-form-field');
    winner.append(elemento('span', '', 'Award the win to'));
    const select = elemento('select');
    select.name = 'equipoGanadorId';
    select.required = true;
    match.equipos.forEach((equipo) => {
      const opcion = elemento('option', '', equipo.nombre);
      opcion.value = equipo.id;
      select.append(opcion);
    });
    winner.append(select);
    agregarFormulario(
      contenedor,
      'Issue referee ruling',
      [
        winner,
        campo('Justification', 'textarea', 'justificacion', { required: '' })
      ],
      'Submit ruling',
      (formData) => post(match, 'dictamen', {
        equipoGanadorId: formData.get('equipoGanadorId'),
        justificacion: formData.get('justificacion')
      }),
      alActualizar
    );
  }

  function render(match, alActualizar) {
    const tarjeta = elemento('article', 'match-workflow');
    const encabezado = elemento('div', 'match-workflow-heading');
    encabezado.append(
      elemento('strong', '', `${match.torneo.nombre} · Round ${match.ronda} · Match ${match.id}`),
      elemento('span', `match-state ${match.estado.toLowerCase()}`, match.estado.replaceAll('_', ' '))
    );
    tarjeta.append(encabezado);

    const enfrentamiento = elemento('div', 'match-workflow-teams');
    match.equipos.forEach((equipo) => {
      const row = elemento('div', 'match-workflow-team');
      row.append(elemento('strong', '', equipo.nombre));
      const reporte = match.marcadoresReportados.find((item) => item.equipo.id === equipo.id);
      row.append(elemento('span', '', reporte ? String(reporte.marcadorPropio) : '—'));
      enfrentamiento.append(row);
    });
    tarjeta.append(enfrentamiento, elemento('p', 'match-score-summary', marcadorTexto(match)));
    if (match.ganador) {
      tarjeta.append(elemento('p', 'match-winner', `Winner: ${match.ganador.nombre}`));
    }
    if (match.disputa) {
      const disputa = elemento('p', 'match-dispute-summary',
        `Dispute ${match.disputa.estado.toLowerCase()}: ${match.disputa.motivo}`);
      if (match.disputa.justificacion) {
        disputa.append(elemento('span', '', ` Ruling: ${match.disputa.justificacion}`));
      }
      tarjeta.append(disputa);
    }

    const acciones = elemento('div', 'match-workflow-actions');
    const equipoUsuario = equipoCapitan(match);
    if (equipoUsuario) agregarAccionesCapitan(acciones, match, equipoUsuario, alActualizar);
    if (usuario && usuario.rol === 'ARBITRO') agregarAccionesArbitro(acciones, match, alActualizar);
    if (acciones.childElementCount) tarjeta.append(acciones);

    const detalles = elemento('details', 'match-audit');
    detalles.append(elemento('summary', '', `Evidence (${match.evidencias.length}) · Event history (${match.eventos.length})`));
    match.evidencias.forEach((evidencia) => {
      detalles.append(elemento('p', '', `${evidencia.equipo.nombre}: ${evidencia.nombre} · ${evidencia.tipo} · ${evidencia.tamanoBytes} bytes`));
    });
    if (match.disputa) {
      detalles.append(elemento('p', '', `Requested by ${match.disputa.solicitante.nombre}; referee: ${match.disputa.arbitro ? match.disputa.arbitro.nombre : 'unassigned'}`));
    }
    match.eventos.forEach((evento) => {
      const actor = evento.usuario ? `${evento.usuario.nombre} · ` : '';
      detalles.append(elemento('p', '', `${new Date(evento.fecha).toLocaleString()} · ${actor}${evento.tipo}: ${evento.descripcion}`));
    });
    if (!match.evidencias.length && !match.eventos.length) {
      detalles.append(elemento('p', '', 'No evidence or events recorded yet.'));
    }
    tarjeta.append(detalles);
    return tarjeta;
  }

  async function loadDashboard() {
    const container = document.querySelector('[data-active-matches]');
    if (!container) return;
    container.replaceChildren();
    try {
      const query = usuario ? `?usuarioId=${encodeURIComponent(usuario.id)}` : '';
      const response = await window.GuildstrikeApi.request(`/api/partidas${query}`);
      const partidas = response.partidas.filter((partida) => estadosActivos.includes(partida.estado));
      if (!partidas.length) {
        container.append(elemento('p', 'match-empty', 'There are no active matches for this account.'));
        return;
      }
      partidas.forEach((partida) => container.append(render(partida, loadDashboard)));
    } catch (error) {
      container.append(elemento('p', 'match-empty', error.message));
    }
  }

  window.GuildstrikePartidas = { render, loadDashboard };
})();

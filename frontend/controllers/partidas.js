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

  function fechaLimiteEvidencia(match) {
    if (!match.fechaFin) return null;
    const limiteMinutos = Number(match.limiteEvidenciaMinutos) || 5;
    return new Date(match.fechaFin).getTime() + limiteMinutos * 60 * 1000;
  }

  function actualizarTemporizadoresEvidencia() {
    document.querySelectorAll('[data-evidence-deadline]').forEach((temporizador) => {
      const restante = Number(temporizador.dataset.evidenceDeadline) - Date.now();
      const segundos = Math.max(0, Math.ceil(restante / 1000));
      const minutos = Math.floor(segundos / 60);
      const restoSegundos = String(segundos % 60).padStart(2, '0');
      const extension = temporizador.dataset.evidenceExtended === 'true';
      temporizador.textContent = restante > 0
        ? `${minutos}:${restoSegundos} remaining`
        : extension ? 'Extended · first upload wins' : 'Evidence window closed';
      temporizador.classList.toggle('expired', restante <= 0);
      const panel = temporizador.closest('.match-evidence-panel');
      if (panel) {
        panel.querySelectorAll('[data-evidence-upload]').forEach((control) => {
          control.disabled = control.dataset.evidenceSubmitted === 'true'
            || (restante <= 0 && !extension);
        });
      }
    });
  }

  window.setInterval(actualizarTemporizadoresEvidencia, 1000);

  function agregarPanelEvidencia(contenedor, match, equipo, alActualizar) {
    const panel = elemento('section', 'match-evidence-panel');
    const encabezado = elemento('div', 'match-evidence-heading');
    encabezado.append(elemento('strong', '', 'Evidence window'));
    const fechaLimite = fechaLimiteEvidencia(match);
    panel.append(
      encabezado,
      elemento(
        'p',
        'match-evidence-copy',
        `Each team has ${Number(match.limiteEvidenciaMinutos) || 5} minutes after the match ends. Your timer stops after your first upload.`
      )
    );

    const equiposConEvidencia = new Set(
      match.evidencias.map((evidencia) => evidencia.equipo.id)
    );
    const estadoEvidencias = elemento('div', 'match-evidence-status');
    match.equipos.forEach((equipoPartida) => {
      const recibida = equiposConEvidencia.has(equipoPartida.id);
      const fila = elemento('div', 'match-evidence-team-status');
      fila.append(elemento(
        'span',
        recibida ? 'evidence-received' : '',
        `${equipoPartida.nombre}: ${recibida ? 'evidence received · timer stopped' : 'waiting for evidence'}`
      ));
      if (!recibida) {
        const temporizador = elemento('time', 'match-evidence-countdown');
        temporizador.dataset.evidenceDeadline = String(fechaLimite);
        temporizador.dataset.evidenceExtended = String(equiposConEvidencia.size === 0);
        temporizador.dateTime = new Date(fechaLimite).toISOString();
        fila.append(temporizador);
      }
      estadoEvidencias.append(fila);
    });
    panel.append(estadoEvidencias);

    if (match.disputa && match.disputa.estado === 'ABIERTO') {
      panel.append(elemento(
        'p',
        'match-evidence-copy',
        'The winner will be announced after the referee resolves the dispute.'
      ));
    } else {
      panel.append(elemento(
        'p',
        'match-evidence-copy',
        'The winner will be announced after both teams submit evidence and the scores match.'
      ));
    }

    const archivo = elemento('input', 'match-file');
    archivo.type = 'file';
    archivo.accept = 'image/png,image/jpeg';
    archivo.setAttribute('aria-label', `Evidence image for ${equipo.nombre}`);
    archivo.dataset.evidenceUpload = '';
    const miEvidencia = equiposConEvidencia.has(equipo.id);
    archivo.dataset.evidenceSubmitted = String(miEvidencia);
    archivo.disabled = miEvidencia;
    const cargar = botonAccion('Upload evidence', async () => {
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
    });
    cargar.dataset.evidenceUpload = '';
    cargar.dataset.evidenceSubmitted = String(miEvidencia);
    cargar.disabled = miEvidencia;
    if (miEvidencia) cargar.textContent = 'Evidence submitted';
    const controles = elemento('div', 'match-evidence-controls');
    controles.append(archivo, cargar);
    panel.append(controles);
    contenedor.append(panel);
    actualizarTemporizadoresEvidencia();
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
      contenedor.append(elemento('p', 'match-phase-note', 'Step 1: start the match to enable match actions.'));
      contenedor.append(botonAccion('Start match', async () => {
        await post(match, 'iniciar', {});
        await alActualizar();
      }));
      return;
    }
    if (match.estado === 'EN_CURSO' && !match.fechaFin) {
      contenedor.append(elemento('p', 'match-phase-note', 'Step 2: finish the game to open the evidence window.'));
      contenedor.append(botonAccion('Finish game', async () => {
        await post(match, 'finalizar', {});
        await alActualizar();
      }));
      return;
    }
    if (!match.fechaFin) return;

    const equiposConEvidencia = new Set(match.evidencias.map((evidencia) => evidencia.equipo.id));
    const deadline = fechaLimiteEvidencia(match);
    const evidenciaAbierta = match.estado !== 'AUDITADA'
      && !match.ganador
      && (deadline > Date.now() || equiposConEvidencia.size === 0);
    if (evidenciaAbierta) {
      agregarPanelEvidencia(contenedor, match, equipo, alActualizar);
    } else {
      contenedor.append(elemento('p', 'match-phase-note', 'The evidence upload window is closed.'));
    }

    const miEvidencia = equiposConEvidencia.has(equipo.id);
    if (!terminado && !miEvidencia) {
      contenedor.append(elemento('p', 'match-phase-note', 'Upload your team evidence before reporting a score or opening a dispute.'));
    }
    if (!terminado && !yaReporto && miEvidencia) {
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
    if (!terminado && !match.disputa && miEvidencia) {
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
    if (!match.disputa) return;
    const evidenceReview = elemento('section', 'match-referee-evidence');
    const evidenceButton = elemento('button', 'match-action-button', 'Review submitted evidence');
    evidenceButton.type = 'button';
    const evidenceList = elemento('div', 'match-referee-evidence-list');
    evidenceButton.addEventListener('click', async () => {
      evidenceButton.disabled = true;
      evidenceList.replaceChildren();
      try {
        const response = await window.GuildstrikeApi.request(
          `/api/partidas/${encodeURIComponent(match.id)}/evidencias?usuarioId=${encodeURIComponent(usuario.id)}`
        );
        if (!response.evidencias.length) {
          evidenceList.append(elemento('p', 'match-action-message', 'No evidence has been submitted.'));
        }
        response.evidencias.forEach((evidencia) => {
          const figure = elemento('figure', 'match-referee-evidence-item');
          const image = elemento('img', 'match-referee-evidence-image');
          image.src = `data:${evidencia.tipo};base64,${evidencia.contenido}`;
          image.alt = `${evidencia.nombre} submitted by ${evidencia.equipo.nombre}`;
          figure.append(
            image,
            elemento('figcaption', '', `${evidencia.equipo.nombre} · ${evidencia.nombre}`)
          );
          evidenceList.append(figure);
        });
      } catch (error) {
        evidenceList.append(elemento('p', 'match-action-message', error.message));
      } finally {
        evidenceButton.disabled = false;
      }
    });
    evidenceReview.append(evidenceButton, evidenceList);
    contenedor.append(evidenceReview);
    if (match.disputa.estado !== 'ABIERTO') return;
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


  // Ciclo de estados de la partida y lo que permite cada estado.
  // Refleja las reglas de backend/models/Partida.js; es el comportamiento
  // que analiza el caso 2 de la Entrega 3 (patrón State).
  const NOMBRES_ESTADO = {
    PROGRAMADA: 'Programada',
    EN_CURSO: 'En curso',
    CONGELADA: 'Congelada',
    FINALIZADA: 'Finalizada',
    AUDITADA: 'Auditada'
  };

  function rutaDeEstados(match) {
    const conDisputa = match.estado === 'CONGELADA' || match.estado === 'AUDITADA';
    return conDisputa
      ? ['PROGRAMADA', 'EN_CURSO', 'CONGELADA', 'AUDITADA']
      : ['PROGRAMADA', 'EN_CURSO', 'FINALIZADA'];
  }

  function detalleEstadoActual(match) {
    if (match.estado === 'EN_CURSO') {
      return match.fechaFin ? 'Juego terminado, faltan reportes' : 'Jugándose';
    }
    if (match.estado === 'CONGELADA') return 'Disputa abierta';
    if (match.estado === 'AUDITADA') return 'Con dictamen del árbitro';
    if (match.estado === 'FINALIZADA') return match.ganador ? `Ganó ${match.ganador.nombre}` : 'Terminada';
    return 'Esperando inicio';
  }

  function cicloPartida(match) {
    const ruta = rutaDeEstados(match);
    const actual = ruta.indexOf(match.estado);
    const seccion = elemento('section', 'match-lifecycle');
    seccion.setAttribute('aria-label', `Ciclo de la partida: ${NOMBRES_ESTADO[match.estado] || match.estado}`);
    seccion.append(elemento('p', 'match-lifecycle-title', 'Ciclo de la partida'));
    const pasos = elemento('ol', 'match-lifecycle-steps');
    ruta.forEach((estado, indice) => {
      const fase = indice < actual ? 'is-done' : indice === actual ? 'is-current' : 'is-next';
      const paso = elemento('li', `match-lifecycle-step ${fase} estado-${estado.toLowerCase()}`);
      paso.append(
        elemento('span', 'match-lifecycle-dot', indice < actual ? '✓' : String(indice + 1)),
        elemento('span', 'match-lifecycle-name', NOMBRES_ESTADO[estado])
      );
      if (indice === actual) paso.append(elemento('span', 'match-lifecycle-detail', detalleEstadoActual(match)));
      if (indice === actual) paso.setAttribute('aria-current', 'step');
      pasos.append(paso);
    });
    seccion.append(pasos);
    const nota = ruta.includes('CONGELADA')
      ? 'Si los dos reportes coinciden, la partida no se congela: pasa de En curso a Finalizada.'
      : 'Si los reportes no coinciden o un capitán abre disputa, pasa a Congelada y después a Auditada con el dictamen.';
    seccion.append(elemento('p', 'match-lifecycle-note', nota));
    return seccion;
  }

  function ventanaEvidenciaAbierta(match) {
    if (!match.fechaFin) return false;
    const deadline = fechaLimiteEvidencia(match);
    return deadline > Date.now() || match.evidencias.length === 0;
  }

  function accionesDelEstado(match) {
    const { estado } = match;
    const terminoJuego = Boolean(match.fechaFin);
    const reportes = match.marcadoresReportados.length;
    const evidencias = match.evidencias.length;
    const accion = (nombre, metodo, quien, permitido, motivo) => ({ nombre, metodo, quien, permitido, motivo });

    const iniciar = estado === 'PROGRAMADA'
      ? accion('Iniciar partida', 'iniciar()', 'Capitán', true, 'Un capitán la arranca')
      : accion('Iniciar partida', 'iniciar()', 'Capitán', false, 'Ya se inició');

    let finalizar;
    if (estado === 'PROGRAMADA') finalizar = accion('Terminar juego', 'finalizarJuego()', 'Capitán', false, 'Primero hay que iniciarla');
    else if (estado === 'EN_CURSO' && !terminoJuego) finalizar = accion('Terminar juego', 'finalizarJuego()', 'Capitán', true, 'Abre el tiempo de evidencias');
    else finalizar = accion('Terminar juego', 'finalizarJuego()', 'Capitán', false, 'El juego ya terminó');

    let evidencia;
    if (!terminoJuego) evidencia = accion('Subir evidencia', 'agregarEvidencia()', 'Capitán', false, 'Se sube al terminar el juego');
    else if (estado === 'AUDITADA') evidencia = accion('Subir evidencia', 'agregarEvidencia()', 'Capitán', false, 'La partida ya tiene dictamen');
    else if (evidencias >= 2) evidencia = accion('Subir evidencia', 'agregarEvidencia()', 'Capitán', false, 'Los dos equipos ya subieron');
    else if (!ventanaEvidenciaAbierta(match)) evidencia = accion('Subir evidencia', 'agregarEvidencia()', 'Capitán', false, 'Se cerró el tiempo para subirla');
    else evidencia = accion('Subir evidencia', 'agregarEvidencia()', 'Capitán', true,
      estado === 'CONGELADA' ? 'Sigue abierta mientras se revisa' : 'Dentro del tiempo límite');

    let reportar;
    if (!terminoJuego) reportar = accion('Reportar resultado', 'registrarResultado()', 'Capitán', false, 'Se reporta al terminar el juego');
    else if (estado === 'CONGELADA') reportar = accion('Reportar resultado', 'registrarResultado()', 'Capitán', false, 'Partida congelada por la disputa');
    else if (estado === 'FINALIZADA' || estado === 'AUDITADA') reportar = accion('Reportar resultado', 'registrarResultado()', 'Capitán', false, 'El resultado ya quedó');
    else reportar = accion('Reportar resultado', 'registrarResultado()', 'Capitán', true,
      `Faltan ${2 - reportes} de 2 reportes; antes se sube la evidencia`);

    let disputa;
    if (match.disputa) disputa = accion('Abrir disputa', 'abrirDisputa()', 'Capitán', false, 'Ya hay una disputa');
    else if (!terminoJuego) disputa = accion('Abrir disputa', 'abrirDisputa()', 'Capitán', false, 'Se abre al terminar el juego');
    else if (estado === 'FINALIZADA' || estado === 'AUDITADA') disputa = accion('Abrir disputa', 'abrirDisputa()', 'Capitán', false, 'La partida ya terminó');
    else disputa = accion('Abrir disputa', 'abrirDisputa()', 'Capitán', true, 'Si no está de acuerdo con el marcador');

    const dictamen = match.disputa && match.disputa.estado === 'ABIERTO'
      ? accion('Emitir dictamen', 'aplicarDictamen()', 'Árbitro', true, 'Decide quién gana y la partida pasa a Auditada')
      : accion('Emitir dictamen', 'aplicarDictamen()', 'Árbitro', false,
        estado === 'AUDITADA' ? 'El dictamen ya se emitió' : 'Solo hay dictamen si hay disputa');

    return [iniciar, finalizar, evidencia, reportar, disputa, dictamen];
  }

  function accionesPorEstado(match) {
    const seccion = elemento('section', 'match-allowed');
    seccion.append(elemento('p', 'match-lifecycle-title',
      `Qué se puede hacer · ${NOMBRES_ESTADO[match.estado] || match.estado}`));
    const lista = elemento('ul', 'match-allowed-list');
    accionesDelEstado(match).forEach((item) => {
      const fila = elemento('li', `match-allowed-item ${item.permitido ? 'is-allowed' : 'is-blocked'}`);
      const cabeza = elemento('span', 'match-allowed-name', `${item.permitido ? '✓' : '✕'} ${item.nombre}`);
      cabeza.append(elemento('code', 'match-allowed-method', item.metodo));
      fila.append(
        cabeza,
        elemento('span', 'match-allowed-reason', `${item.quien} · ${item.permitido ? '' : 'Bloqueado: '}${item.motivo}`)
      );
      lista.append(fila);
    });
    seccion.append(lista);
    return seccion;
  }

  function render(match, alActualizar) {
    const tarjeta = elemento('article', 'match-workflow');
    const encabezado = elemento('div', 'match-workflow-heading');
    const estadoVisible = match.estado === 'EN_CURSO' && match.fechaFin
      ? 'finished · reports open'
      : match.estado.replaceAll('_', ' ').toLowerCase();
    encabezado.append(
      elemento('strong', '', `${match.torneo.nombre} · Round ${match.ronda} · Match ${String(match.id).split('-').slice(-2).join('-')}`),
      elemento('span', `match-state ${match.estado.toLowerCase()}`, estadoVisible)
    );
    tarjeta.append(encabezado);
    tarjeta.append(cicloPartida(match));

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
    tarjeta.append(accionesPorEstado(match));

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
      const partidas = response.partidas.filter((partida) => {
        if (estadosActivos.includes(partida.estado)) return true;
        if (partida.estado !== 'FINALIZADA' || !partida.fechaFin) return false;
        const equiposConEvidencia = new Set(
          partida.evidencias.map((evidencia) => evidencia.equipo.id)
        );
        return !partida.ganador
          && (!partida.equipos.every((equipo) => equiposConEvidencia.has(equipo.id))
            || equiposConEvidencia.size === 0);
      });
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

function mostrarError(formulario, mensaje) {
  formulario.querySelector('[data-auth-message]').textContent = mensaje;
}

async function enviarFormulario(formulario, endpoint, datos) {
  const boton = formulario.querySelector('button[type="submit"]');
  boton.disabled = true;
  mostrarError(formulario, '');

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos)
    });
    const resultado = await response.json();

    if (!response.ok || !resultado.ok) {
      mostrarError(formulario, resultado.error || 'No se pudo completar la solicitud.');
      return;
    }

    if (!window.GuildstrikeSession.save(resultado.usuario)) {
      mostrarError(formulario, 'No se pudo guardar la sesión. Revisa la configuración del navegador.');
      return;
    }
    window.location.assign('/views/dashboard.html');
  } catch (error) {
    console.error('No se pudo completar la solicitud de autenticación:', error);
    mostrarError(formulario, 'No se pudo conectar con el servidor. Inténtalo de nuevo.');
  } finally {
    boton.disabled = false;
  }
}

document.querySelector('.login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const formulario = event.currentTarget;
  enviarFormulario(formulario, '/api/auth/login', {
    correo: formulario.elements.email.value,
    password: formulario.elements.password.value
  });
});

document.querySelector('.register-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const formulario = event.currentTarget;
  enviarFormulario(formulario, '/api/auth/register', {
    nombre: formulario.elements['display-name'].value,
    correo: formulario.elements.email.value,
    password: formulario.elements.password.value
  });
});

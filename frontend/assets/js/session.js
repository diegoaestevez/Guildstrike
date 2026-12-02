(function () {
  const claveUsuarioActivo = 'guildstrikeUser';
  const rolesValidos = ['CAPITAN', 'ARBITRO', 'ADMINISTRADOR'];

  function validarUsuario(usuario) {
    return usuario &&
      typeof usuario === 'object' &&
      typeof usuario.id === 'string' &&
      typeof usuario.nombre === 'string' &&
      typeof usuario.correo === 'string' &&
      rolesValidos.includes(usuario.rol);
  }

  function read() {
    let valor;
    try {
      valor = window.localStorage.getItem(claveUsuarioActivo);
    } catch (error) {
      console.error('No se pudo leer la sesión de Guildstrike.', error);
      return null;
    }

    if (!valor) return null;

    try {
      const usuario = JSON.parse(valor);
      if (validarUsuario(usuario)) return usuario;
      window.localStorage.removeItem(claveUsuarioActivo);
      return null;
    } catch (error) {
      console.error('La sesión guardada de Guildstrike no es válida.', error);
      try {
        window.localStorage.removeItem(claveUsuarioActivo);
      } catch (storageError) {
        console.error('No se pudo limpiar la sesión inválida de Guildstrike.', storageError);
      }
      return null;
    }
  }

  function save(usuario) {
    if (!validarUsuario(usuario)) {
      console.error('No se guardó la sesión: los datos del usuario no son válidos.');
      return false;
    }

    try {
      window.localStorage.setItem(claveUsuarioActivo, JSON.stringify(usuario));
      return true;
    } catch (error) {
      console.error('No se pudo guardar la sesión de Guildstrike.', error);
      return false;
    }
  }

  function clear() {
    try {
      window.localStorage.removeItem(claveUsuarioActivo);
      return true;
    } catch (error) {
      console.error('No se pudo limpiar la sesión de Guildstrike.', error);
      return false;
    }
  }

  function logout() {
    clear();
    window.location.assign('./login.html');
  }

  window.GuildstrikeSession = { read, save, clear, logout };
})();

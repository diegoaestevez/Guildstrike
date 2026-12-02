(function () {
  async function request(url, options = {}) {
    const config = {
      method: options.method || 'GET',
      headers: { Accept: 'application/json' }
    };

    if (options.body !== undefined) {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(options.body);
    }

    const response = await fetch(url, config);
    const resultado = await response.json();
    if (!response.ok || !resultado.ok) {
      const error = new Error(resultado.error || 'La solicitud no pudo completarse.');
      error.status = response.status;
      throw error;
    }
    return resultado;
  }

  window.GuildstrikeApi = { request };
})();

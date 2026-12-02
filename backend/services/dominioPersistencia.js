const Capitan = require('../models/Capitan');
const Equipo = require('../models/Equipo');
const Integrante = require('../models/Integrante');
const TorneoEliminacionSimple = require('../models/TorneoEliminacionSimple');

function crearEquipoDominio(documento) {
  const usuario = documento.capitan;
  if (!usuario || !usuario._id) {
    throw new Error('El equipo no tiene un capitán válido');
  }

  const capitan = new Capitan(String(usuario._id), usuario.nombre, usuario.correo);
  const equipo = new Equipo(String(documento._id), documento.nombre, capitan);
  (documento.integrantes || []).forEach((integrante) => {
    equipo.agregarIntegrante(
      new Integrante(String(integrante._id), integrante.nombre, integrante.correo)
    );
  });
  return equipo;
}

function crearTorneoDominio(documento, equipos) {
  const torneo = new TorneoEliminacionSimple(String(documento._id), documento.nombre);
  equipos.forEach((equipo) => torneo.inscribirEquipo(equipo));
  torneo.estado = documento.estado;
  return torneo;
}

module.exports = { crearEquipoDominio, crearTorneoDominio };

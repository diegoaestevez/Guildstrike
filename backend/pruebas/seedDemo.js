// Crea las cuentas y equipos de prueba para la demo (se puede correr varias veces)
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const conectarMongoDB = require('../config/db');
const Usuario = require('../persistence/Usuario');
const EquipoPersistido = require('../persistence/Equipo');

const PASSWORD = 'Demo12345';
const JUEGO = 'Valorant';
const EQUIPOS = ['Alpha', 'Bravo', 'Charlie', 'Delta'];

async function crearUsuario(nombre, correo, rol, passwordHash) {
  return Usuario.findOneAndUpdate(
    { correo },
    { $set: { nombre, rol }, $setOnInsert: { correo, passwordHash } },
    { new: true, upsert: true }
  );
}

async function main() {
  await conectarMongoDB();
  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  await crearUsuario('Admin Demo', 'admin@demo.com', 'ADMINISTRADOR', passwordHash);
  await crearUsuario('Arbitro Demo', 'arbitro@demo.com', 'ARBITRO', passwordHash);
  // Capitán sin equipo para probar el caso de error de 3 integrantes
  await crearUsuario('Capitan Echo', 'echo.capitan@demo.com', 'CAPITAN', passwordHash);

  for (const nombreEquipo of EQUIPOS) {
    const clave = nombreEquipo.toLowerCase();
    const capitan = await crearUsuario(`Capitan ${nombreEquipo}`, `${clave}.capitan@demo.com`, 'CAPITAN', passwordHash);
    const integrantes = [];
    for (let i = 1; i <= 3; i += 1) {
      const jugador = await crearUsuario(`Jugador ${nombreEquipo} ${i}`, `${clave}.j${i}@demo.com`, 'CAPITAN', passwordHash);
      integrantes.push({ nombre: jugador.nombre, correo: jugador.correo });
    }
    await EquipoPersistido.findOneAndUpdate(
      { nombre: nombreEquipo, capitan: capitan._id },
      { $set: { juego: JUEGO, tamanoEquipo: 4, integrantes } },
      { new: true, upsert: true }
    );
    console.log(`Equipo ${nombreEquipo} listo (capitán ${capitan.correo})`);
  }

  console.log(`\nListo. Todas las cuentas usan la contraseña: ${PASSWORD}`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Error al crear los datos de prueba:', error.message);
  await mongoose.disconnect();
  process.exit(1);
});

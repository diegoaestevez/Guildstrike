const mongoose = require('mongoose');

async function conectarMongoDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error('Falta MONGODB_URI. Configura la URI de MongoDB Atlas en el archivo .env.');
  }

  try {
    return await mongoose.connect(uri);
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    throw new Error(`No se pudo conectar a MongoDB Atlas: ${detalle}`);
  }
}

module.exports = conectarMongoDB;

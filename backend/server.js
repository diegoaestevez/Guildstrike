const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const express = require('express');
const mongoose = require('mongoose');
const conectarMongoDB = require('./config/db');
const rutasAuth = require('./routes/auth');
const rutasEquipos = require('./routes/equipos');
const rutasTorneos = require('./routes/torneos');
const rutasPartidas = require('./routes/partidas');
const rutasAdmin = require('./routes/admin');
const rutasNotificaciones = require('./routes/notificaciones');
const archivarTorneosFinalizados = require('./services/archivarTorneosFinalizados');

const app = express();
const frontendPath = path.resolve(__dirname, '..', 'frontend');
const puerto = process.env.PORT || 3000;
const estadosMongoDB = ['disconnected', 'connected', 'connecting', 'disconnecting'];

app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/api/auth', rutasAuth);
app.use('/api/equipos', rutasEquipos);
app.use('/api/torneos', rutasTorneos);
app.use('/api/partidas', rutasPartidas);
app.use('/api/admin', rutasAdmin);
app.use('/api/notificaciones', rutasNotificaciones);

app.get('/api/health', (req, res) => {
  const estadoMongoDB = mongoose.connection.readyState;
  const conectado = estadoMongoDB === 1;

  res.status(conectado ? 200 : 503).json({
    status: conectado ? 'ok' : 'degraded',
    server: 'running',
    mongodb: {
      status: estadosMongoDB[estadoMongoDB] || 'unknown',
      connected: conectado
    }
  });
});

app.get('/login.html', (req, res) => {
  res.redirect('/views/login.html');
});

app.get('/', (req, res) => {
  res.redirect('/views/dashboard.html');
});

app.use(express.static(frontendPath));

app.listen(puerto, () => {
  console.log(`Servidor Guildstrike listo en http://localhost:${puerto}`);
  conectarMongoDB()
    .then(() => {
      console.log('Conexión a MongoDB Atlas establecida.');
      archivarTorneosFinalizados()
        .then((cantidad) => {
          if (cantidad) console.log(`Se archivaron ${cantidad} torneos finalizados.`);
        })
        .catch((error) => console.error('Error al archivar torneos finalizados:', error));
      rutasPartidas.procesarVencimientosEvidencia()
        .catch((error) => console.error('Error al procesar vencimientos de evidencia:', error));
      const temporizadorEvidencia = setInterval(() => {
        rutasPartidas.procesarVencimientosEvidencia()
          .catch((error) => console.error('Error al procesar vencimientos de evidencia:', error));
      }, 15000);
      temporizadorEvidencia.unref();
    })
    .catch((error) => {
      console.error(`MongoDB Atlas no está disponible: ${error.message}`);
    });
});

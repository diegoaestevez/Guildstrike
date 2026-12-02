const express = require('express');
const bcrypt = require('bcryptjs');
const Usuario = require('../persistence/Usuario');

const router = express.Router();
const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const respuestaUsuario = (usuario) => ({
  id: usuario._id.toString(),
  nombre: usuario.nombre,
  correo: usuario.correo,
  rol: usuario.rol
});

router.post('/register', async (req, res) => {
  const { nombre, correo, password } = req.body || {};
  const nombreNormalizado = typeof nombre === 'string' ? nombre.trim() : '';
  const correoNormalizado = typeof correo === 'string' ? correo.trim().toLowerCase() : '';

  if (
    !nombreNormalizado ||
    !correoValido.test(correoNormalizado) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    Buffer.byteLength(password, 'utf8') > 72
  ) {
    return res.status(400).json({
      ok: false,
      error: 'Ingresa un nombre, un correo válido y una contraseña de 8 a 72 bytes.'
    });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const usuario = await Usuario.create({
      nombre: nombreNormalizado,
      correo: correoNormalizado,
      passwordHash
    });

    return res.status(201).json({ ok: true, usuario: respuestaUsuario(usuario) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ ok: false, error: 'Ya existe una cuenta con ese correo.' });
    }

    console.error('Error al registrar usuario:', error);
    return res.status(500).json({ ok: false, error: 'No se pudo crear la cuenta.' });
  }
});

router.post('/login', async (req, res) => {
  const { correo, password } = req.body || {};
  const correoNormalizado = typeof correo === 'string' ? correo.trim().toLowerCase() : '';

  if (!correoValido.test(correoNormalizado) || typeof password !== 'string' || !password) {
    return res.status(400).json({ ok: false, error: 'Ingresa un correo y una contraseña válidos.' });
  }

  try {
    const usuario = await Usuario.findOne({ correo: correoNormalizado });
    if (!usuario || !(await bcrypt.compare(password, usuario.passwordHash))) {
      return res.status(401).json({ ok: false, error: 'Correo o contraseña incorrectos.' });
    }

    return res.json({ ok: true, usuario: respuestaUsuario(usuario) });
  } catch (error) {
    console.error('Error al iniciar sesión:', error);
    return res.status(500).json({ ok: false, error: 'No se pudo iniciar sesión.' });
  }
});

module.exports = router;

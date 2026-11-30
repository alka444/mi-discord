require('node:dns/promises').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const dns = require('dns').promises;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 900 * 1024
});

const JWT_SECRET = process.env.JWT_SECRET || 'clave_respaldo_cambiar_en_env';

app.use(express.json({ limit: '500kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// 1. Conectar a MongoDB Atlas
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('Conectado a MongoDB Atlas'))
  .catch((err) => console.error('Error conectando a MongoDB:', err));

// 2. Modelos de la base de datos
const usuarioSchema = new mongoose.Schema({
  email: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  username: { type: String, required: true, unique: true, trim: true },
  password: { type: String, required: true },
  avatar: { type: String, default: '' },
  bio: { type: String, default: '¡Hola! Soy nuevo en Mini Discord.', maxlength: 160 }
});


const mensajeSchema = new mongoose.Schema({
  user: String,
  usuarioId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Usuario',
    default: null
  },
  canalId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Canal',
    default: null
  },
  text: String,
  image: { type: String, default: '' },
  fecha: { type: Date, default: Date.now }
});

// Modelo de servidores
const servidorSchema = new mongoose.Schema({
  nombre: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 50
  },
  icono: {
    type: String,
    default: ''
  },
  propietarioId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Usuario',
    required: true
  },
  fechaCreacion: {
    type: Date,
    default: Date.now
  }
});

// Modelo de canales
const canalSchema = new mongoose.Schema({
  servidorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Servidor',
    required: true
  },
  nombre: {
    type: String,
    required: true,
    trim: true,
    maxlength: 50
  },
  tipo: {
    type: String,
    enum: ['texto', 'voz'],
    default: 'texto'
  },
  fechaCreacion: {
    type: Date,
    default: Date.now
  }
});

// Modelo de miembros
const miembroSchema = new mongoose.Schema({
  usuarioId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Usuario',
    required: true
  },
  servidorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Servidor',
    required: true
  },
  rol: {
    type: String,
    enum: ['propietario', 'administrador', 'miembro'],
    default: 'miembro'
  },
  fechaIngreso: {
    type: Date,
    default: Date.now
  }
});

// Índices de la base de datos
miembroSchema.index(
  { usuarioId: 1, servidorId: 1 },
  { unique: true }
);

canalSchema.index(
  { servidorId: 1, nombre: 1 },
  { unique: true }
);

mensajeSchema.index({ canalId: 1, fecha: -1 });

// Crear los modelos
const Usuario = mongoose.model('Usuario', usuarioSchema);
const Mensaje = mongoose.model('Mensaje', mensajeSchema);
const Servidor = mongoose.model('Servidor', servidorSchema);
const Canal = mongoose.model('Canal', canalSchema);
const Miembro = mongoose.model('Miembro', miembroSchema);


// Función para verificar formato y comprobar que el dominio de correo exista realmente
async function validarCorreoReal(email) {
  if (typeof email !== 'string') return false;
  const limpio = email.trim().toLowerCase();

  // Verificar estructura básica: texto@dominio.extension
  const formatoValido = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(limpio);
  if (!formatoValido) return false;

  // Verificar en internet si el dominio tiene servidores de correo (MX) activos
  const dominio = limpio.split('@')[1];
  try {
    const registrosMx = await dns.resolveMx(dominio);
    return Array.isArray(registrosMx) && registrosMx.length > 0;
  } catch (err) {
    return false;
  }
}

// Middleware para verificar el token en rutas HTTP

async function verificarToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  let datos;

  try {
    datos = jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return res.status(401).json({
      error: 'Sesión inválida o expirada'
    });
  }

  try {
    const usuario = await Usuario.findOne({
      username: datos.username
    }).select('_id username');

    if (!usuario) {
      return res.status(401).json({
        error: 'El usuario no existe'
      });
    }

    req.username = usuario.username;
    req.usuarioId = usuario._id;

    next();
  } catch (error) {
    console.error('Error verificando usuario:', error);
    res.status(500).json({
      error: 'Error al verificar la sesión'
    });
  }
}


// 3. Ruta para CREAR CUENTA (Correo + Usuario + Contraseña)
app.post('/api/register', async (req, res) => {
  try {
    const { email, username, password } = req.body;

    if (!email || !username || !password) {
      return res.status(400).json({ error: 'Completa todos los campos.' });
    }

    const emailLimpio = email.trim().toLowerCase();
    const usernameLimpio = username.trim();

    if (usernameLimpio.length < 3 || password.length < 4) {
      return res.status(400).json({ error: 'El usuario debe tener al menos 3 letras y la contraseña 4 caracteres.' });
    }

    // Comprobar que el correo tenga formato válido y su dominio exista
    const correoValido = await validarCorreoReal(emailLimpio);
    if (!correoValido) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido y real.' });
    }

    // Comprobar si el correo o el nombre de usuario ya están registrados
    const correoExistente = await Usuario.findOne({ email: emailLimpio });
    if (correoExistente) {
      return res.status(400).json({ error: 'Ese correo electrónico ya está registrado.' });
    }

    const usuarioExistente = await Usuario.findOne({ username: usernameLimpio });
    if (usuarioExistente) {
      return res.status(400).json({ error: 'Ese nombre de usuario ya está ocupado.' });
    }

    const passwordEncriptada = await bcrypt.hash(password, 10);

    const nuevoUsuario = new Usuario({
      email: emailLimpio,
      username: usernameLimpio,
      password: passwordEncriptada
    });

    await nuevoUsuario.save();

    const token = jwt.sign({ username: nuevoUsuario.username }, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({
      token,
      username: nuevoUsuario.username,
      avatar: nuevoUsuario.avatar,
      bio: nuevoUsuario.bio
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al crear la cuenta.' });
  }
});

// 4. Ruta para INICIAR SESIÓN (Correo + Contraseña)
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
    }

    const emailLimpio = email.trim().toLowerCase();
    const usuario = await Usuario.findOne({ email: emailLimpio });

    if (!usuario) {
      return res.status(400).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const esValida = await bcrypt.compare(password, usuario.password);
    if (!esValida) {
      return res.status(400).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const token = jwt.sign({ username: usuario.username }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      token,
      username: usuario.username,
      avatar: usuario.avatar || '',
      bio: usuario.bio || ''
    });
  } catch (error) {
    console.error('Error al iniciar sesión:', error);
    res.status(500).json({ error: 'Error al iniciar sesión.' });
  }
});

// 5. Ruta para ACTUALIZAR PERFIL (foto y bio)
app.put('/api/profile', verificarToken, async (req, res) => {
  try {
    const { avatar, bio } = req.body;

    if (avatar !== undefined && avatar !== '') {
      const esImagenValida = typeof avatar === 'string' &&
        (avatar.startsWith('data:image/jpeg;base64,') || avatar.startsWith('data:image/png;base64,')) &&
        avatar.length < 150000;

      if (!esImagenValida) {
        return res.status(400).json({ error: 'Formato de imagen no válido o demasiado pesado.' });
      }
    }

    const bioLimpia = typeof bio === 'string' ? bio.trim().slice(0, 160) : '';

    const actualizaciones = { bio: bioLimpia };
    if (avatar !== undefined) {
      actualizaciones.avatar = avatar;
    }

    const usuarioActualizado = await Usuario.findOneAndUpdate(
      { username: req.username },
      actualizaciones,
      { new: true }
    );

    io.emit('perfil actualizado', {
      username: usuarioActualizado.username,
      avatar: usuarioActualizado.avatar
    });

    res.json({
      username: usuarioActualizado.username,
      avatar: usuarioActualizado.avatar,
      bio: usuarioActualizado.bio
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar el perfil.' });
  }
});

// 6. Ruta para VER EL PERFIL DE CUALQUIER USUARIO
app.get('/api/users/:username', verificarToken, async (req, res) => {
  try {
    const usuario = await Usuario.findOne({ username: req.params.username }, 'username avatar bio');
    if (!usuario) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }
    res.json({
      username: usuario.username,
      avatar: usuario.avatar || '',
      bio: usuario.bio || 'Sin biografía.'
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener perfil.' });
  }
});


// ==========================================
// API DE SERVIDORES
// ==========================================

// Crear un servidor
app.post('/api/servers', verificarToken, async (req, res) => {
  const nombre = typeof req.body?.nombre === 'string'
    ? req.body.nombre.trim()
    : '';

  if (nombre.length < 2 || nombre.length > 50) {
    return res.status(400).json({
      error: 'El nombre debe tener entre 2 y 50 caracteres.'
    });
  }

  const sesion = await mongoose.startSession();

  try {
    let nuevoServidor;
    let canalGeneral;

    await sesion.withTransaction(async () => {

      // 1. Crear el servidor
      nuevoServidor = new Servidor({
        nombre,
        propietarioId: req.usuarioId
      });

      await nuevoServidor.save({ session: sesion });

      // 2. Crear el canal general
      canalGeneral = new Canal({
        servidorId: nuevoServidor._id,
        nombre: 'general',
        tipo: 'texto'
      });

      await canalGeneral.save({ session: sesion });

      // 3. Registrar al propietario como miembro
      const nuevoMiembro = new Miembro({
        usuarioId: req.usuarioId,
        servidorId: nuevoServidor._id,
        rol: 'propietario'
      });

      await nuevoMiembro.save({ session: sesion });
    });

    res.status(201).json({
      servidor: nuevoServidor,
      canal: canalGeneral
    });

  } catch (error) {
    console.error('Error al crear servidor:', error);

    res.status(500).json({
      error: 'No se pudo crear el servidor.'
    });

  } finally {
    await sesion.endSession();
  }
});


// Obtener los servidores del usuario
app.get('/api/servers', verificarToken, async (req, res) => {
  try {
    const membresias = await Miembro.find({
      usuarioId: req.usuarioId
    }).populate('servidorId');

    const servidores = membresias
      .filter(miembro => miembro.servidorId)
      .map(miembro => ({
        ...miembro.servidorId.toObject(),
        rol: miembro.rol
      }));

    res.json(servidores);

  } catch (error) {
    console.error('Error al obtener servidores:', error);

    res.status(500).json({
      error: 'No se pudieron obtener los servidores.'
    });
  }
});


// Obtener los canales de un servidor
app.get('/api/servers/:id/channels', verificarToken, async (req, res) => {
  try {
    const servidorId = req.params.id;

    if (!mongoose.isObjectIdOrHexString(servidorId)) {
      return res.status(400).json({
        error: 'Identificador de servidor inválido.'
      });
    }

    // Comprobar que el usuario pertenece al servidor
    const membresia = await Miembro.findOne({
      usuarioId: req.usuarioId,
      servidorId
    });

    if (!membresia) {
      return res.status(403).json({
        error: 'No tienes acceso a este servidor.'
      });
    }

    const canales = await Canal.find({
      servidorId
    }).sort({ fechaCreacion: 1 });

    res.json(canales);

  } catch (error) {
    console.error('Error al obtener canales:', error);

    res.status(500).json({
      error: 'No se pudieron obtener los canales.'
    });
  }
});


// 7. Middleware de Socket.io
io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('No autorizado'));

  try {
    const datos = jwt.verify(token, JWT_SECRET);
    socket.username = datos.username;
    next();
  } catch (err) {
    next(new Error('Sesión expirada o inválida'));
  }
});

// 8. Eventos del chat en tiempo real
io.on('connection', async (socket) => {
  console.log('Usuario autenticado conectado:', socket.username);

  try {
    const historial = await Mensaje.find().sort({ fecha: 1 }).limit(50).lean();
    const usuarios = await Usuario.find({}, 'username avatar').lean();

    const mapaAvatares = {};
    usuarios.forEach((u) => {
      mapaAvatares[u.username] = u.avatar || '';
    });

    const historialConAvatares = historial.map((msg) => ({
      ...msg,
      avatar: mapaAvatares[msg.user] || ''
    }));

    socket.emit('cargar historial', historialConAvatares);
  } catch (error) {
    console.error('Error al cargar historial:', error);
  }

  socket.on('chat message', async (data) => {
    try {
      const text = typeof data?.text === 'string' ? data.text.trim().slice(0, 2000) : '';
      const image = typeof data?.image === 'string' ? data.image : '';
      const esImagenValida = image === '' ||
        (/^data:image\/(jpeg|png|webp);base64,/i.test(image) && image.length < 700000);

      if (!text && !image) return;
      if (!esImagenValida) {
        socket.emit('chat error', { error: 'Formato de imagen no válido o demasiado pesado.' });
        return;
      }

      const nuevoMensaje = new Mensaje({
        user: socket.username,
        text,
        image
      });
      await nuevoMensaje.save();

      const usuarioActual = await Usuario.findOne({ username: socket.username }, 'avatar').lean();

      io.emit('chat message', {
        user: socket.username,
        avatar: usuarioActual ? usuarioActual.avatar : '',
        text,
        image
      });
    } catch (error) {
      console.error('Error al guardar mensaje:', error);
    }
  });

  socket.on('disconnect', () => {
    console.log('Usuario desconectado:', socket.username);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor corriendo en el puerto ${PORT}`);
});
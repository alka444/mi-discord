let socket = null;
let modoRegistro = false;
let nuevoAvatarBase64 = undefined;

// Elementos de autenticación
const authContainer = document.getElementById('auth-container');
const appContainer = document.getElementById('app-container');
const authForm = document.getElementById('auth-form');
const authTitle = document.getElementById('auth-title');
const authSubtitle = document.getElementById('auth-subtitle');
const authEmail = document.getElementById('auth-email');
const usernameGroup = document.getElementById('username-group');
const authUsername = document.getElementById('auth-username');
const authPassword = document.getElementById('auth-password');
const authError = document.getElementById('auth-error');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authSwitchText = document.getElementById('auth-switch-text');
const authSwitchLink = document.getElementById('auth-switch-link');

// Elementos del chat y panel inferior
const currentUserSpan = document.getElementById('current-user');
const currentUserAvatar = document.getElementById('current-user-avatar');
const logoutBtn = document.getElementById('logout-btn');
const form = document.getElementById('chat-form');
const messageInput = document.getElementById('message-input');
const messagesList = document.getElementById('messages');
const imageFileInput = document.getElementById('image-file-input');
const imagePreview = document.getElementById('image-preview');
const imagePreviewImg = document.getElementById('image-preview-img');
const cancelImageBtn = document.getElementById('cancel-image-btn');
let imagenChatBase64 = '';

// Elementos del modal de Editar Perfil
const openEditProfileBtn = document.getElementById('open-edit-profile');
const editProfileModal = document.getElementById('edit-profile-modal');
const editProfileForm = document.getElementById('edit-profile-form');
const editAvatarPreview = document.getElementById('edit-avatar-preview');
const avatarFileInput = document.getElementById('avatar-file-input');
const editBioInput = document.getElementById('edit-bio-input');
const editProfileError = document.getElementById('edit-profile-error');
const cancelEditProfileBtn = document.getElementById('cancel-edit-profile');

// Elementos del modal de Ver Perfil
const viewProfileModal = document.getElementById('view-profile-modal');
const viewProfileAvatar = document.getElementById('view-profile-avatar');
const viewProfileUsername = document.getElementById('view-profile-username');
const viewProfileBio = document.getElementById('view-profile-bio');
const closeViewProfileBtn = document.getElementById('close-view-profile');

function obtenerUrlAvatar(avatar, username) {
  if (avatar && avatar.startsWith('data:image/')) {
    return avatar;
  }
  const rawInicial = (username || '?').trim().charAt(0).toUpperCase();
  const inicial = /[A-Z0-9ÑÁÉÍÓÚ]/.test(rawInicial) ? rawInicial : '?';
  const colores = ['#5865f2', '#23a55a', '#f0b232', '#da373c', '#eb459e', '#00a8fc'];
  let hash = 0;
  for (let i = 0; i < (username || '').length; i++) {
    hash = username.charCodeAt(i) + ((hash << 5) - hash);
  }
  const color = colores[Math.abs(hash) % colores.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="${color}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="60" font-weight="bold">${inicial}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function procesarImagen(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 128;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function procesarImagenChat(file) {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Tipo de imagen no válido.'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('La imagen supera el límite de 8 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        let resultado = canvas.toDataURL('image/jpeg', 0.82);
        if (resultado.length >= 700000) {
          resultado = canvas.toDataURL('image/jpeg', 0.68);
        }
        if (resultado.length >= 700000) {
          reject(new Error('No se pudo comprimir la imagen lo suficiente.'));
          return;
        }
        resolve(resultado);
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

// Alternar entre Iniciar Sesión (solo correo y clave) y Registrarse (correo, usuario y clave)
authSwitchLink.addEventListener('click', (e) => {
  e.preventDefault();
  modoRegistro = !modoRegistro;
  authError.textContent = '';

  if (modoRegistro) {
    authTitle.textContent = 'Crear una cuenta';
    authSubtitle.textContent = 'Regístrate con tu correo electrónico';
    usernameGroup.classList.remove('hidden');
    authUsername.required = true;
    authSubmitBtn.textContent = 'Registrarse';
    authSwitchText.textContent = '¿Ya tienes una cuenta?';
    authSwitchLink.textContent = 'Iniciar sesión';
  } else {
    authTitle.textContent = '¡Te damos la bienvenida de nuevo!';
    authSubtitle.textContent = 'Inicia sesión con tu correo para entrar al chat';
    usernameGroup.classList.add('hidden');
    authUsername.required = false;
    authSubmitBtn.textContent = 'Iniciar sesión';
    authSwitchText.textContent = '¿Necesitas una cuenta?';
    authSwitchLink.textContent = 'Registrarse';
  }
});

// Enviar formulario de Login o Registro
authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.textContent = '';

  const ruta = modoRegistro ? '/api/register' : '/api/login';
  const payload = modoRegistro
    ? { email: authEmail.value, username: authUsername.value, password: authPassword.value }
    : { email: authEmail.value, password: authPassword.value };

  try {
    const respuesta = await fetch(ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const datos = await respuesta.json();

    if (!respuesta.ok) {
      authError.textContent = datos.error || 'Ocurrió un error';
      return;
    }

    localStorage.setItem('token', datos.token);
    localStorage.setItem('username', datos.username);
    localStorage.setItem('avatar', datos.avatar || '');
    localStorage.setItem('bio', datos.bio || '');
    iniciarChat(datos.token, datos.username);
  } catch (err) {
    authError.textContent = 'No se pudo conectar con el servidor.';
  }
});

async function abrirPerfilDeUsuario(username) {
  const token = localStorage.getItem('token');
  if (!token) return;

  try {
    const respuesta = await fetch(`/api/users/${encodeURIComponent(username)}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!respuesta.ok) return;

    const perfil = await respuesta.json();
    viewProfileUsername.textContent = perfil.username;
    viewProfileAvatar.src = obtenerUrlAvatar(perfil.avatar, perfil.username);
    viewProfileBio.textContent = perfil.bio || 'Sin biografía.';
    viewProfileModal.classList.remove('hidden');
  } catch (err) {
    console.error('Error al cargar perfil:', err);
  }
}

closeViewProfileBtn.addEventListener('click', () => {
  viewProfileModal.classList.add('hidden');
});

viewProfileModal.addEventListener('click', (e) => {
  if (e.target === viewProfileModal) viewProfileModal.classList.add('hidden');
});

function agregarMensajeEnPantalla(data) {
  const item = document.createElement('li');
  item.dataset.username = data.user;

  const avatarImg = document.createElement('img');
  avatarImg.className = 'avatar-small message-avatar';
  avatarImg.src = obtenerUrlAvatar(data.avatar, data.user);
  avatarImg.alt = data.user;
  avatarImg.addEventListener('click', () => abrirPerfilDeUsuario(data.user));

  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-content';

  const autor = document.createElement('span');
  autor.className = 'message-author';
  autor.textContent = data.user;
  autor.addEventListener('click', () => abrirPerfilDeUsuario(data.user));

  const texto = document.createElement('span');
  texto.className = 'message-text';
  texto.textContent = data.text || '';

  contentDiv.appendChild(autor);
  if (data.text) contentDiv.appendChild(texto);

  if (data.image) {
    const imagen = document.createElement('img');
    imagen.className = 'message-image';
    imagen.src = data.image;
    imagen.alt = `Imagen enviada por ${data.user}`;
    imagen.addEventListener('click', () => window.open(data.image, '_blank', 'noopener,noreferrer'));
    contentDiv.appendChild(imagen);
  }

  item.appendChild(avatarImg);
  item.appendChild(contentDiv);

  messagesList.appendChild(item);
  messagesList.scrollTop = messagesList.scrollHeight;
}

function iniciarChat(token, username) {
  authContainer.classList.add('hidden');
  appContainer.classList.remove('hidden');
  currentUserSpan.textContent = username;
  currentUserAvatar.src = obtenerUrlAvatar(localStorage.getItem('avatar'), username);

  socket = io({
    auth: { token }
  });

  socket.on('cargar historial', (mensajes) => {
    messagesList.innerHTML = '';
    mensajes.forEach((msg) => {
      agregarMensajeEnPantalla(msg);
    });
  });

  socket.on('chat message', (data) => {
    agregarMensajeEnPantalla(data);
  });

  socket.on('perfil actualizado', ({ username: userEditado, avatar }) => {
    const nuevaUrl = obtenerUrlAvatar(avatar, userEditado);
    document.querySelectorAll(`#messages li[data-username="${CSS.escape(userEditado)}"] .message-avatar`)
      .forEach((img) => {
        img.src = nuevaUrl;
      });
  });

  socket.on('chat error', ({ error }) => {
    alert(error);
  });

  socket.on('connect_error', () => {
    cerrarSesion();
  });
}

openEditProfileBtn.addEventListener('click', () => {
  const username = localStorage.getItem('username');
  const avatar = localStorage.getItem('avatar') || '';
  const bio = localStorage.getItem('bio') || '';

  nuevoAvatarBase64 = undefined;
  editProfileError.textContent = '';
  editAvatarPreview.src = obtenerUrlAvatar(avatar, username);
  editBioInput.value = bio;
  avatarFileInput.value = '';
  editProfileModal.classList.remove('hidden');
});

cancelEditProfileBtn.addEventListener('click', () => {
  editProfileModal.classList.add('hidden');
});

editProfileModal.addEventListener('click', (e) => {
  if (e.target === editProfileModal) editProfileModal.classList.add('hidden');
});

avatarFileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  try {
    nuevoAvatarBase64 = await procesarImagen(file);
    editAvatarPreview.src = nuevoAvatarBase64;
  } catch (err) {
    editProfileError.textContent = 'No se pudo procesar esa imagen.';
  }
});

imageFileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  try {
    imagenChatBase64 = await procesarImagenChat(file);
    imagePreviewImg.src = imagenChatBase64;
    imagePreview.classList.remove('hidden');
  } catch (err) {
    imagenChatBase64 = '';
    imagePreview.classList.add('hidden');
    imageFileInput.value = '';
    alert(err.message);
  }
});

cancelImageBtn.addEventListener('click', () => {
  imagenChatBase64 = '';
  imagePreviewImg.src = '';
  imagePreview.classList.add('hidden');
  imageFileInput.value = '';
});

editProfileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  editProfileError.textContent = '';

  const token = localStorage.getItem('token');
  const payload = { bio: editBioInput.value };
  if (nuevoAvatarBase64 !== undefined) {
    payload.avatar = nuevoAvatarBase64;
  }

  try {
    const respuesta = await fetch('/api/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    const datos = await respuesta.json();
    if (!respuesta.ok) {
      editProfileError.textContent = datos.error || 'Error al guardar perfil.';
      return;
    }

    localStorage.setItem('avatar', datos.avatar || '');
    localStorage.setItem('bio', datos.bio || '');
    currentUserAvatar.src = obtenerUrlAvatar(datos.avatar, datos.username);
    editProfileModal.classList.add('hidden');
  } catch (err) {
    editProfileError.textContent = 'Error de conexión al guardar.';
  }
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if ((messageInput.value.trim() || imagenChatBase64) && socket) {
    socket.emit('chat message', {
      text: messageInput.value,
      image: imagenChatBase64
    });
    messageInput.value = '';
    imagenChatBase64 = '';
    imagePreviewImg.src = '';
    imagePreview.classList.add('hidden');
    imageFileInput.value = '';
  }
});

function cerrarSesion() {
  localStorage.removeItem('token');
  localStorage.removeItem('username');
  localStorage.removeItem('avatar');
  localStorage.removeItem('bio');
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  messagesList.innerHTML = '';
  authEmail.value = '';
  authUsername.value = '';
  authPassword.value = '';
  appContainer.classList.add('hidden');
  authContainer.classList.remove('hidden');
}

logoutBtn.addEventListener('click', cerrarSesion);

const tokenGuardado = localStorage.getItem('token');
const usuarioGuardado = localStorage.getItem('username');

if (tokenGuardado && usuarioGuardado) {
  iniciarChat(tokenGuardado, usuarioGuardado);
}
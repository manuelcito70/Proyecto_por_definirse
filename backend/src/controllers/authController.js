const os = require('os');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { Usuario, Rol, Carrera } = require('../models');
const { SECRET_KEY } = require('../middleware/auth');
const { sendEmail } = require('../utils/mailer');
const { logActividad } = require('../utils/auditLogger');

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const VIRTUAL_IFACE_RE = /vmware|vmnet|virtualbox|vbox|vethernet|hyper-v|wsl|docker|loopback|tailscale|zerotier/i;

/**
 * Obtiene la IP IPv4 real de Wi-Fi / Ethernet de esta PC para que los enlaces
 * funcionen al abrir el correo desde el celular en la misma red.
 */
const getLanWifiIp = () => {
  const candidates = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const addr of addrs || []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      let score = 1;
      if (VIRTUAL_IFACE_RE.test(name) || addr.address === '192.168.56.1') score = 0;
      else if (/wi-?fi|wlan|wireless/i.test(name)) score = 3;
      else if (/ethernet|en\d|eth\d/i.test(name)) score = 2;
      candidates.push({ address: addr.address, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.score > 0 ? candidates[0].address : null;
};

const isLocalOrVirtualHost = (hostname) => {
  if (!hostname) return true;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '192.168.56.1') return true;
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if (!VIRTUAL_IFACE_RE.test(name)) continue;
    if ((addrs || []).some((a) => a.address === hostname)) return true;
  }
  return false;
};

/**
 * Obtiene la URL base del Frontend dinámicamente según el dispositivo/navegador que envía la petición.
 * Si la petición viene desde localhost o una IP virtual (ej. vEthernet/VMware), la reemplaza por la IP Wi-Fi real
 * para que el enlace de verificación abra también desde celulares en la misma red.
 */
const getFrontendUrl = (req) => {
  const wifiIp = getLanWifiIp();
  const resolveOrigin = (rawOrigin) => {
    try {
      const u = new URL(rawOrigin);
      if (wifiIp && isLocalOrVirtualHost(u.hostname)) {
        const port = u.port || '5173';
        return `${u.protocol}//${wifiIp}:${port}`;
      }
      return u.origin;
    } catch {
      return null;
    }
  };

  if (req?.headers?.origin) {
    const resolved = resolveOrigin(req.headers.origin);
    if (resolved) return resolved;
  }
  if (req?.headers?.referer) {
    const resolved = resolveOrigin(req.headers.referer);
    if (resolved) return resolved;
  }
  if (req?.headers?.host) {
    const hostIp = req.headers.host.split(':')[0];
    const proto = req.secure || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    if (wifiIp && isLocalOrVirtualHost(hostIp)) {
      return `${proto}://${wifiIp}:5173`;
    }
    if (hostIp) {
      return `${proto}://${hostIp}:5173`;
    }
  }
  return wifiIp ? `http://${wifiIp}:5173` : FRONTEND_URL;
};

// ============================================================
// LOGIN
// ============================================================
const login = async (req, res) => {
  const { email, username, password } = req.body;
  const identifier = (email || username || '').trim();

  if (!identifier || !password) {
    return res.status(400).json({ mensaje: 'Correo electronico y contrasena son requeridos' });
  }

  try {
    const user = await Usuario.findOne({
      where: {
        [Op.or]: [
          { email: { [Op.iLike]: identifier } },
          { email: { [Op.iLike]: `${identifier}@%` } }
        ]
      },
      include: [
        { model: Rol, as: 'rol' },
        { model: Carrera, as: 'carrera' }
      ]
    });

    if (!user) {
      return res.status(401).json({ mensaje: 'Credenciales incorrectas' });
    }

    if (!user.activo) {
      return res.status(401).json({ mensaje: 'Usuario inactivo. Contacte al administrador.' });
    }

    // Verificar si el correo fue confirmado
    if (user.is_verified === false) {
      return res.status(403).json({
        mensaje: 'Tu correo electronico aun no ha sido verificado. Revisa tu bandeja de entrada y haz clic en el enlace de confirmacion.',
        no_verificado: true
      });
    }

    const valid = await user.verificarPassword(password);
    if (!valid) {
      return res.status(401).json({ mensaje: 'Credenciales incorrectas' });
    }

    await user.update({ ultimo_acceso: new Date() });

    const roleName = user.rol?.nombre || 'usuario';
    const payload = {
      id: user.id_usuario,
      email: user.email,
      rol: roleName,
      id_carrera: user.id_carrera
    };

    const token = jwt.sign(payload, SECRET_KEY, { expiresIn: '12h' });

    logActividad({ user: { id: user.id_usuario, email: user.email, nombre: user.nombre, rol: roleName, id_carrera: user.id_carrera, carrera_nombre: user.carrera?.nombre }, ip: req.ip }, {
      modulo: 'SISTEMA',
      accion: 'LOGIN',
      descripcion: `Inicio de sesión del usuario "${user.nombre}" (${user.email})`,
      detalles: { id_usuario: user.id_usuario, rol: roleName }
    });

    return res.json({
      token,
      user: {
        id: user.id_usuario,
        email: user.email,
        username: user.email.split('@')[0],
        nombre: user.nombre,
        rol: roleName,
        cargo: roleName,
        carrera: user.carrera?.nombre || 'Ingenieria de Sistemas',
        id_carrera: user.id_carrera
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ mensaje: 'Error del servidor al procesar inicio de sesion' });
  }
};

// ============================================================
// REGISTER  (con verificacion por correo)
// ============================================================
const register = async (req, res) => {
  const { email, username, password, nombre, rol, id_rol, id_carrera, cargo, carrera } = req.body;
  const finalEmail = (email || (username ? (username.includes('@') ? username : `${username}@uagrm.edu.bo`) : '')).trim();

  if (!finalEmail || !password || !nombre) {
    return res.status(400).json({ mensaje: 'Correo electronico, contrasena y nombre son requeridos' });
  }

  if (password.length < 6) {
    return res.status(400).json({ mensaje: 'La contrasena debe tener al menos 6 caracteres' });
  }

  try {
    const existe = await Usuario.findOne({ where: { email: { [Op.iLike]: finalEmail } } });
    if (existe) {
      return res.status(400).json({ mensaje: 'El correo electronico ya esta registrado' });
    }

    // Resolver rol: el registro público SIEMPRE asigna rol estándar (docente), nunca admin ni superadmin
    let targetRol = (rol || cargo || 'docente').toLowerCase();
    if (targetRol === 'admin' || targetRol === 'superadmin' || targetRol === 'director') {
      targetRol = 'docente';
    }
    const rolRecord = await Rol.findOne({ where: { nombre: targetRol } })
                   || await Rol.findOne({ where: { nombre: 'docente' } });
    const resolvedRolId = rolRecord ? rolRecord.id_rol : null;

    // Resolver carrera
    let resolvedCarreraId = id_carrera;
    if (!resolvedCarreraId && carrera) {
      let carreraRecord = await Carrera.findOne({ where: { nombre: { [Op.iLike]: `%${carrera.trim()}%` } } });
      if (!carreraRecord && carrera.toLowerCase().includes('sistemas')) {
        carreraRecord = await Carrera.findOne({ where: { nombre: { [Op.iLike]: '%Sistemas%' } } });
      }
      if (carreraRecord) resolvedCarreraId = carreraRecord.id_carrera;
    }
    if (!resolvedCarreraId) {
      const carreraRecord = await Carrera.findOne({ where: { nombre: 'Ingenieria de Sistemas' } })
                         || await Carrera.findOne();
      resolvedCarreraId = carreraRecord ? carreraRecord.id_carrera : null;
    }

    if (!resolvedRolId || !resolvedCarreraId) {
      return res.status(500).json({ mensaje: 'No se pudo asignar rol o carrera predeterminada' });
    }

    // Generar token de verificacion
    const verificationToken = crypto.randomBytes(32).toString('hex');

    const newUser = await Usuario.create({
      email: finalEmail,
      password_hash: password,
      nombre: nombre.trim(),
      id_rol: resolvedRolId,
      id_carrera: resolvedCarreraId,
      activo: true,
      is_verified: false,
      verification_token: verificationToken
    });

    // Enviar correo de verificacion con la URL dinamica del dispositivo
    const frontendBase = getFrontendUrl(req);
    const verifyUrl = `${frontendBase}/verificar-correo?token=${verificationToken}`;
    const emailResult = await sendEmail({
      to: finalEmail,
      subject: 'Confirma tu cuenta - SIGAD FINI',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #0b2545; color: white; padding: 20px; text-align: center; border-bottom: 4px solid #c1121f;">
            <h2 style="margin: 0; font-size: 20px; letter-spacing: 1px;">SIGAD - DIRECCION DE CARRERA FINI</h2>
            <p style="margin: 5px 0 0; color: #c5a059; font-size: 13px;">Universidad Autonoma Gabriel Rene Moreno</p>
          </div>
          <div style="padding: 30px; color: #1e293b; line-height: 1.6;">
            <h3 style="color: #1d4ed8; margin-top: 0;">Hola, ${nombre.trim()}!</h3>
            <p>Gracias por registrarte en el Sistema de Archivo y Gestion Documental (SIGAD) de la Facultad Integral de Ichilo.</p>
            <p>Para activar tu cuenta, por favor haz clic en el siguiente boton:</p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${verifyUrl}" style="background: linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%); color: white; padding: 14px 36px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block;">
                Confirmar mi Correo
              </a>
            </div>
            <p style="font-size: 13px; color: #64748b;">Si el boton no funciona, copia y pega este enlace en tu navegador:</p>
            <p style="font-size: 12px; color: #94a3b8; word-break: break-all;">${verifyUrl}</p>
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
            <p style="font-size: 12px; color: #94a3b8;">Si tu no creaste esta cuenta, puedes ignorar este mensaje.</p>
          </div>
          <div style="background-color: #f1f5f9; padding: 12px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
            UAGRM &mdash; Facultad Integral del Ichilo &middot; Yapacani, Santa Cruz, Bolivia
          </div>
        </div>
      `,
      text: `Hola ${nombre.trim()}, confirma tu cuenta visitando: ${verifyUrl}`
    });

    const mensajeBase = 'Cuenta creada exitosamente. Revisa tu correo electronico para confirmar tu cuenta.';
    const mensajeFinal = emailResult.ok
      ? mensajeBase
      : mensajeBase + ' (Nota: el correo de confirmacion no se pudo enviar. Contacta al administrador.)';

    logActividad({ user: { id: newUser.id_usuario, email: newUser.email, nombre: newUser.nombre, id_carrera: resolvedCarreraId }, ip: req.ip }, {
      modulo: 'USUARIOS',
      accion: 'REGISTRO',
      descripcion: `Registro de nuevo usuario "${newUser.nombre}" (${newUser.email}) - Correo de verificación enviado`,
      detalles: { id_usuario: newUser.id_usuario }
    });

    return res.status(201).json({
      mensaje: mensajeFinal,
      user: {
        id: newUser.id_usuario,
        email: newUser.email,
        nombre: newUser.nombre
      }
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ mensaje: 'Error del servidor al registrar usuario' });
  }
};

// ============================================================
// VERIFICAR CORREO ELECTRONICO
// ============================================================
const verifyEmail = async (req, res) => {
  const { token } = req.query;

  if (!token) {
    return res.status(400).json({ mensaje: 'Token de verificacion no proporcionado', ok: false });
  }

  try {
    const user = await Usuario.findOne({ where: { verification_token: token } });

    if (!user) {
      return res.status(400).json({ mensaje: 'Token de verificacion invalido o ya utilizado', ok: false });
    }

    if (user.is_verified) {
      return res.json({ mensaje: 'Tu correo ya fue verificado anteriormente. Ya puedes iniciar sesion.', ok: true });
    }

    await user.update({
      is_verified: true,
      verification_token: null
    });

    logActividad({ user: { id: user.id_usuario, email: user.email, nombre: user.nombre, id_carrera: user.id_carrera }, ip: req.ip }, {
      modulo: 'USUARIOS',
      accion: 'MODIFICACION',
      descripcion: `El usuario "${user.nombre}" (${user.email}) verificó satisfactoriamente su correo electrónico`,
      detalles: { id_usuario: user.id_usuario }
    });

    return res.json({
      mensaje: 'Correo electronico verificado exitosamente. Ya puedes iniciar sesion.',
      ok: true
    });
  } catch (err) {
    console.error('Verify email error:', err);
    return res.status(500).json({ mensaje: 'Error del servidor al verificar correo', ok: false });
  }
};

// ============================================================
// REENVIAR CORREO DE VERIFICACION
// ============================================================
const resendVerification = async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ mensaje: 'Correo electronico requerido' });
  }

  try {
    const user = await Usuario.findOne({ where: { email: { [Op.iLike]: email.trim() } } });
    if (!user) {
      return res.json({ mensaje: 'Si el correo esta registrado, se reenviara el enlace de verificacion.' });
    }

    if (user.is_verified) {
      return res.json({ mensaje: 'Tu correo ya esta verificado. Puedes iniciar sesion normalmente.' });
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    await user.update({ verification_token: verificationToken });

    const frontendBase = getFrontendUrl(req);
    const verifyUrl = `${frontendBase}/verificar-correo?token=${verificationToken}`;
    await sendEmail({
      to: user.email,
      subject: 'Confirma tu cuenta - SIGAD FINI',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #0b2545; color: white; padding: 20px; text-align: center; border-bottom: 4px solid #c1121f;">
            <h2 style="margin: 0; font-size: 20px;">SIGAD - DIRECCION DE CARRERA FINI</h2>
          </div>
          <div style="padding: 30px; color: #1e293b; line-height: 1.6;">
            <h3 style="color: #1d4ed8; margin-top: 0;">Hola, ${user.nombre}!</h3>
            <p>Has solicitado reenviar el enlace de verificacion. Haz clic en el boton para confirmar tu correo:</p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${verifyUrl}" style="background: linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%); color: white; padding: 14px 36px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block;">
                Confirmar mi Correo
              </a>
            </div>
          </div>
        </div>
      `,
      text: `Confirma tu cuenta: ${verifyUrl}`
    });

    return res.json({ mensaje: 'Se ha reenviado el correo de verificacion. Revisa tu bandeja de entrada.' });
  } catch (err) {
    console.error('Resend verification error:', err);
    return res.status(500).json({ mensaje: 'Error del servidor' });
  }
};

// ============================================================
// LISTAR CARRERAS ACTIVAS
// ============================================================
const getCarreras = async (req, res) => {
  try {
    const carreras = await Carrera.findAll({
      where: { activo: true },
      attributes: ['id_carrera', 'nombre'],
      order: [['nombre', 'ASC']]
    });
    return res.json(carreras);
  } catch (err) {
    console.error('Get carreras error:', err);
    return res.status(500).json({ mensaje: 'Error al obtener carreras' });
  }
};

module.exports = { login, register, verifyEmail, resendVerification, getCarreras };

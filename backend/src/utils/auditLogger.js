const { HistorialActividad, Usuario, Carrera } = require('../models');

/**
 * Registra una acción de auditoría en la base de datos
 * @param {Object} req - Express request object (contiene req.user y req.ip)
 * @param {Object} data - Datos de la actividad
 * @param {string} data.modulo - 'EXPEDIDOS' | 'RECIBIDOS' | 'ACTAS' | 'DOCENTES' | 'AUXILIARES' | 'USUARIOS' | 'SISTEMA'
 * @param {string} data.accion - 'REGISTRO' | 'MODIFICACION' | 'ELIMINACION' | 'DESCARGA'
 * @param {string} data.descripcion - Explicación clara y legible de qué se hizo
 * @param {Object} [data.detalles] - Metadatos adicionales (id del registro, etc.)
 */
const logActividad = async (req, { modulo, accion, descripcion, detalles = null }) => {
  try {
    const user = req?.user || {};
    const id_usuario = user.id || user.id_usuario || null;
    let nombre_usuario = user.nombre || null;
    let email_usuario = user.email || 'desconocido';
    let rol_usuario = user.rol || null;
    let id_carrera = user.id_carrera || null;
    let carrera_nombre = user.carrera_nombre || user.carrera || null;

    // Si falta nombre o carrera, intentar enriquecer desde BD
    if (id_usuario && (!nombre_usuario || !carrera_nombre)) {
      try {
        const u = await Usuario.findByPk(id_usuario, {
          include: [{ model: Carrera, as: 'carrera', attributes: ['nombre'] }]
        });
        if (u) {
          nombre_usuario = nombre_usuario || u.nombre;
          email_usuario = email_usuario || u.email;
          carrera_nombre = carrera_nombre || u.carrera?.nombre;
        }
      } catch (e) {
        // Continuar con los datos disponibles
      }
    }

    if (!nombre_usuario) {
      nombre_usuario = email_usuario.split('@')[0] || 'Usuario del sistema';
    }

    const ip_origen = req?.ip || req?.headers?.['x-forwarded-for'] || req?.connection?.remoteAddress || '127.0.0.1';

    await HistorialActividad.create({
      id_usuario,
      nombre_usuario,
      email_usuario,
      rol_usuario,
      id_carrera,
      carrera_nombre,
      modulo,
      accion,
      descripcion,
      detalles,
      ip_origen,
      fecha_hora: new Date()
    });
  } catch (err) {
    console.error('[AUDIT_LOGGER_ERROR]', err?.message || err);
  }
};

module.exports = { logActividad };

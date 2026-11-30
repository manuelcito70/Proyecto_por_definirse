const { Op } = require('sequelize');
const { HistorialActividad, Usuario, Rol, Carrera } = require('../models');
const { logActividad } = require('../utils/auditLogger');

/**
 * Obtener historial de actividades con filtros y paginación
 */
const getActividades = async (req, res) => {
  try {
    const { modulo, accion, busqueda, limit = 50, offset = 0 } = req.query;

    const where = {};

    // Si es superadmin o admin puede ver el historial
    // Si tiene carrera asignada y no es superadmin, puede opcionalmente filtrarse por carrera
    if (req.user.rol !== 'superadmin' && req.user.id_carrera) {
      // Permitir ver de su carrera o registros globales
      where[Op.or] = [
        { id_carrera: req.user.id_carrera },
        { id_carrera: null }
      ];
    }

    if (modulo && modulo !== 'all') {
      where.modulo = modulo.toUpperCase();
    }

    if (accion && accion !== 'all') {
      where.accion = accion.toUpperCase();
    }

    if (busqueda && busqueda.trim()) {
      const q = `%${busqueda.trim()}%`;
      const searchCondition = {
        [Op.or]: [
          { descripcion: { [Op.iLike]: q } },
          { nombre_usuario: { [Op.iLike]: q } },
          { email_usuario: { [Op.iLike]: q } },
          { carrera_nombre: { [Op.iLike]: q } }
        ]
      };

      if (where[Op.or]) {
        where[Op.and] = [
          { [Op.or]: where[Op.or] },
          searchCondition
        ];
        delete where[Op.or];
      } else {
        Object.assign(where, searchCondition);
      }
    }

    const { count, rows } = await HistorialActividad.findAndCountAll({
      where,
      order: [['fecha_hora', 'DESC']],
      limit: Math.min(parseInt(limit, 10) || 50, 100),
      offset: parseInt(offset, 10) || 0
    });

    return res.json({
      total: count,
      actividades: rows
    });
  } catch (err) {
    console.error('Error al obtener actividades:', err);
    return res.status(500).json({ mensaje: 'Error al obtener historial de actividades', error: err.message });
  }
};

/**
 * Listar usuarios del sistema para administración
 */
const getUsuarios = async (req, res) => {
  try {
    const where = {};
    // Si no es superadmin, lista usuarios de su propia carrera
    if (req.user.rol !== 'superadmin' && req.user.id_carrera) {
      where.id_carrera = req.user.id_carrera;
    }

    const usuarios = await Usuario.findAll({
      where,
      attributes: ['id_usuario', 'nombre', 'email', 'activo', 'is_verified', 'id_rol', 'id_carrera', 'created_at', 'ultimo_acceso'],
      include: [
        { model: Rol, as: 'rol', attributes: ['id_rol', 'nombre', 'cargo'] },
        { model: Carrera, as: 'carrera', attributes: ['id_carrera', 'nombre'] }
      ],
      order: [['created_at', 'DESC']]
    });

    const roles = await Rol.findAll({
      attributes: ['id_rol', 'nombre', 'cargo']
    });

    return res.json({
      usuarios,
      roles
    });
  } catch (err) {
    console.error('Error al listar usuarios:', err);
    return res.status(500).json({ mensaje: 'Error al listar usuarios', error: err.message });
  }
};

/**
 * Activar / Desactivar cuenta de un usuario
 */
const toggleEstadoUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const { activo } = req.body;

    if (id === req.user.id || id === req.user.id_usuario) {
      return res.status(400).json({ mensaje: 'No puedes desactivar tu propia cuenta de usuario' });
    }

    const targetUser = await Usuario.findByPk(id, {
      include: [{ model: Rol, as: 'rol' }]
    });

    if (!targetUser) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    // Un admin normal no puede modificar a un superadmin
    if (targetUser.rol?.nombre === 'superadmin' && req.user.rol !== 'superadmin') {
      return res.status(403).json({ mensaje: 'No tienes permisos para modificar al superadministrador' });
    }

    await targetUser.update({ activo: Boolean(activo) });

    logActividad(req, {
      modulo: 'USUARIOS',
      accion: 'MODIFICACION',
      descripcion: `${activo ? 'Reactivó' : 'Desactivó'} la cuenta del usuario "${targetUser.nombre}" (${targetUser.email})`,
      detalles: { id_usuario_afectado: id, nuevo_estado_activo: activo }
    });

    return res.json({
      mensaje: `Usuario ${activo ? 'activado' : 'desactivado'} exitosamente`,
      usuario: {
        id_usuario: targetUser.id_usuario,
        activo: targetUser.activo
      }
    });
  } catch (err) {
    console.error('Error al cambiar estado de usuario:', err);
    return res.status(500).json({ mensaje: 'Error al modificar usuario', error: err.message });
  }
};

/**
 * Eliminar un usuario del sistema (por ejemplo, usuario infractor)
 */
const eliminarUsuario = async (req, res) => {
  try {
    const { id } = req.params;

    if (id === req.user.id || id === req.user.id_usuario) {
      return res.status(400).json({ mensaje: 'No puedes eliminar tu propia cuenta de usuario' });
    }

    const targetUser = await Usuario.findByPk(id, {
      include: [{ model: Rol, as: 'rol' }]
    });

    if (!targetUser) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    // Protección: no permitir que nadie elimine al superadmin
    if (targetUser.rol?.nombre === 'superadmin') {
      return res.status(403).json({ mensaje: 'No está permitido eliminar la cuenta superadministrador' });
    }

    const nombreEliminado = targetUser.nombre;
    const emailEliminado = targetUser.email;

    await targetUser.destroy();

    logActividad(req, {
      modulo: 'USUARIOS',
      accion: 'ELIMINACION',
      descripcion: `Eliminó permanentemente al usuario "${nombreEliminado}" (${emailEliminado}) del sistema`,
      detalles: { id_usuario_eliminado: id, email: emailEliminado, nombre: nombreEliminado }
    });

    return res.json({ mensaje: `El usuario "${nombreEliminado}" fue eliminado exitosamente de la plataforma` });
  } catch (err) {
    console.error('Error al eliminar usuario:', err);
    return res.status(500).json({ mensaje: 'Error al eliminar usuario del sistema', error: err.message });
  }
};

/**
 * Cambiar rol de un usuario
 */
const cambiarRolUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const { id_rol } = req.body;

    if (!id_rol) {
      return res.status(400).json({ mensaje: 'id_rol es requerido' });
    }

    const rolDestino = await Rol.findByPk(id_rol);
    if (!rolDestino) {
      return res.status(404).json({ mensaje: 'Rol no encontrado' });
    }

    const targetUser = await Usuario.findByPk(id, {
      include: [{ model: Rol, as: 'rol' }]
    });

    if (!targetUser) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    // No permitir cambiar rol del superadmin
    if (targetUser.rol?.nombre === 'superadmin' && req.user.rol !== 'superadmin') {
      return res.status(403).json({ mensaje: 'No tienes permiso para modificar al superadmin' });
    }

    const rolAnterior = targetUser.rol?.nombre || 'sin rol';
    await targetUser.update({ id_rol });

    logActividad(req, {
      modulo: 'USUARIOS',
      accion: 'MODIFICACION',
      descripcion: `Cambió el rol del usuario "${targetUser.nombre}" (${targetUser.email}) de "${rolAnterior}" a "${rolDestino.nombre}"`,
      detalles: { id_usuario_afectado: id, id_rol_nuevo: id_rol, rol_nuevo: rolDestino.nombre }
    });

    return res.json({
      mensaje: `Rol asignado correctamente a "${rolDestino.nombre}"`,
      rol: rolDestino
    });
  } catch (err) {
    console.error('Error al cambiar rol:', err);
    return res.status(500).json({ mensaje: 'Error al cambiar rol del usuario', error: err.message });
  }
};

module.exports = {
  getActividades,
  getUsuarios,
  toggleEstadoUsuario,
  eliminarUsuario,
  cambiarRolUsuario
};

const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const HistorialActividad = sequelize.define('HistorialActividad', {
  id_actividad: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  id_usuario: {
    type: DataTypes.UUID,
    allowNull: true
  },
  nombre_usuario: {
    type: DataTypes.STRING(200),
    allowNull: false
  },
  email_usuario: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  rol_usuario: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  id_carrera: {
    type: DataTypes.UUID,
    allowNull: true
  },
  carrera_nombre: {
    type: DataTypes.STRING(150),
    allowNull: true
  },
  modulo: {
    type: DataTypes.STRING(50),
    allowNull: false
    // 'EXPEDIDOS', 'RECIBIDOS', 'ACTAS', 'DOCENTES', 'AUXILIARES', 'USUARIOS', 'SISTEMA'
  },
  accion: {
    type: DataTypes.STRING(50),
    allowNull: false
    // 'REGISTRO', 'MODIFICACION', 'ELIMINACION', 'DESCARGA'
  },
  descripcion: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  detalles: {
    type: DataTypes.JSONB,
    allowNull: true
  },
  ip_origen: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  fecha_hora: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'historial_actividades',
  timestamps: true,
  underscored: true
});

module.exports = HistorialActividad;

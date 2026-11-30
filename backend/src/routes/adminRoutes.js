const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/roleMiddleware');
const adminController = require('../controllers/adminController');

// Todas las rutas de administración requieren autenticación y rol administrativo
router.use(verifyToken);
router.use(requireRole('superadmin', 'admin', 'director'));

// Historial de auditoría
router.get('/actividades', adminController.getActividades);

// Gestión de usuarios
router.get('/usuarios', adminController.getUsuarios);
router.put('/usuarios/:id/estado', adminController.toggleEstadoUsuario);
router.put('/usuarios/:id/rol', adminController.cambiarRolUsuario);
router.delete('/usuarios/:id', adminController.eliminarUsuario);

module.exports = router;

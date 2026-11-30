import React, { useState, useEffect, useCallback } from 'react';
import {
  getActividades,
  getAdminUsuarios,
  toggleEstadoUsuario,
  cambiarRolUsuario,
  eliminarUsuario
} from '../services/api';
import LoadingState from './LoadingState';
import EmptyState from './EmptyState';
import DeleteButton from './DeleteButton';

/**
 * Formatea una fecha ISO a hora oficial de Bolivia (America/La_Paz)
 */
function formatearFechaBolivia(isoString) {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    return d.toLocaleString('es-BO', {
      timeZone: 'America/La_Paz',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  } catch (e) {
    return isoString;
  }
}

const HistorialActividades = ({ user }) => {
  const [activeTab, setActiveTab] = useState('actividades'); // 'actividades' | 'usuarios'

  // Estados de Auditoría
  const [actividades, setActividades] = useState([]);
  const [totalActividades, setTotalActividades] = useState(0);
  const [loadingActividades, setLoadingActividades] = useState(true);
  const [filtroModulo, setFiltroModulo] = useState('all');
  const [filtroAccion, setFiltroAccion] = useState('all');
  const [busqueda, setBusqueda] = useState('');

  // Estados de Usuarios
  const [usuarios, setUsuarios] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loadingUsuarios, setLoadingUsuarios] = useState(false);
  const [busquedaUsuario, setBusquedaUsuario] = useState('');
  const [userToDelete, setUserToDelete] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Mensaje de notificación temporal
  const [feedback, setFeedback] = useState(null);

  const showFeedback = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4000);
  };

  // Cargar actividades
  const fetchActividades = useCallback(async () => {
    try {
      setLoadingActividades(true);
      const data = await getActividades({
        modulo: filtroModulo,
        accion: filtroAccion,
        busqueda: busqueda.trim(),
        limit: 100
      });
      setActividades(data.actividades || []);
      setTotalActividades(data.total || 0);
    } catch (err) {
      console.error('Error cargando actividades:', err);
      showFeedback('Error al cargar historial: ' + err.message, 'error');
    } finally {
      setLoadingActividades(false);
    }
  }, [filtroModulo, filtroAccion, busqueda]);

  // Cargar usuarios
  const fetchUsuarios = useCallback(async () => {
    try {
      setLoadingUsuarios(true);
      const data = await getAdminUsuarios();
      setUsuarios(data.usuarios || []);
      setRoles(data.roles || []);
    } catch (err) {
      console.error('Error cargando usuarios:', err);
      showFeedback('Error al cargar usuarios: ' + err.message, 'error');
    } finally {
      setLoadingUsuarios(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'actividades') {
      fetchActividades();
    } else {
      fetchUsuarios();
    }
  }, [activeTab, fetchActividades, fetchUsuarios]);

  // Manejar cambio de estado de usuario
  const handleToggleEstado = async (u) => {
    try {
      setActionLoading(true);
      const nuevoEstado = !u.activo;
      await toggleEstadoUsuario(u.id_usuario, nuevoEstado);
      showFeedback(`Usuario ${u.nombre} ${nuevoEstado ? 'activado' : 'desactivado'} correctamente`);
      fetchUsuarios();
    } catch (err) {
      showFeedback(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Manejar cambio de rol
  const handleCambiarRol = async (u, id_rol) => {
    try {
      setActionLoading(true);
      await cambiarRolUsuario(u.id_usuario, id_rol);
      showFeedback(`Rol de ${u.nombre} actualizado correctamente`);
      fetchUsuarios();
    } catch (err) {
      showFeedback(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Confirmar eliminación de usuario
  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      setActionLoading(true);
      await eliminarUsuario(userToDelete.id_usuario);
      showFeedback(`El usuario "${userToDelete.nombre}" fue eliminado de la plataforma exitosamente`);
      setUserToDelete(null);
      fetchUsuarios();
    } catch (err) {
      showFeedback(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Helper para badge de módulo
  const getModuloBadge = (modulo) => {
    switch (modulo) {
      case 'EXPEDIDOS':
        return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700';
      case 'RECIBIDOS':
        return 'bg-red-50 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700';
      case 'ACTAS':
        return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700';
      case 'DOCENTES':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700';
      case 'AUXILIARES':
        return 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700';
      case 'USUARIOS':
        return 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-700';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    }
  };

  // Helper para badge de acción
  const getAccionBadge = (accion) => {
    switch (accion) {
      case 'REGISTRO':
        return {
          bg: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700',
          icon: 'add_circle',
          label: 'REGISTRO'
        };
      case 'MODIFICACION':
        return {
          bg: 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700',
          icon: 'edit',
          label: 'MODIFICÓ'
        };
      case 'ELIMINACION':
        return {
          bg: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-900/50 dark:text-red-200 dark:border-red-700 font-bold',
          icon: 'delete',
          label: 'ELIMINÓ'
        };
      case 'DESCARGA':
        return {
          bg: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700',
          icon: 'download',
          label: 'DESCARGÓ'
        };
      default:
        return {
          bg: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-300',
          icon: 'info',
          label: accion
        };
    }
  };

  // Filtrado local de usuarios
  const usuariosFiltrados = usuarios.filter((u) => {
    if (!busquedaUsuario.trim()) return true;
    const q = busquedaUsuario.toLowerCase();
    return (
      (u.nombre && u.nombre.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.carrera?.nombre && u.carrera.nombre.toLowerCase().includes(q)) ||
      (u.rol?.nombre && u.rol.nombre.toLowerCase().includes(q))
    );
  });

  return (
    <div className="flex flex-col w-full pb-10">
      {/* Notificación flotante de feedback */}
      {feedback && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-emerald-700 text-white border-emerald-800'
          }`}
        >
          <span className="material-symbols-outlined text-lg">
            {feedback.type === 'error' ? 'error' : 'check_circle'}
          </span>
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. Header Banner Institucional */}
      <section className="relative overflow-hidden rounded-2xl bg-surface-container-lowest p-4 sm:p-space-xl border border-surface-container shadow-[0_8px_30px_rgba(11,37,69,0.06)] mb-5">
        <div className="hidden md:block absolute -right-10 top-0 bottom-0 w-80 bg-gradient-to-bl from-[#c1121f] via-[#d90429] to-[#8b0000] pointer-events-none transform skew-x-[-20deg] opacity-95"></div>
        <div className="hidden md:block absolute right-64 top-0 bottom-0 w-8 bg-[#0b2545] pointer-events-none transform skew-x-[-20deg]"></div>
        <div className="hidden md:block absolute right-72 top-0 bottom-0 w-2 bg-[#c5a059] pointer-events-none transform skew-x-[-20deg]"></div>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-3 py-0.5 text-on-surface-variant font-label-badge text-caption mb-1.5 border border-slate-200/80 dark:border-slate-700 shadow-xs">
              <span className="material-symbols-outlined text-[#c1121f] text-sm">security</span>
              <span className="font-bold text-[#0b2545] dark:text-slate-200">Módulo de Administración y Auditoría</span>
            </div>

            <h1 className="font-institutional-serif text-[19px] sm:text-[25px] md:text-[30px] text-[#0b2545] dark:text-white font-bold tracking-tight leading-snug">
              Historial de Actividades y Control de Accesos
            </h1>
            <p className="font-body-md text-xs sm:text-body-md text-on-surface-variant mt-0.5">
              Trazabilidad integral de operaciones (creación, edición, eliminación y descargas) · Gestión de cuentas
            </p>
          </div>

          {/* Selector de Sub-Pestaña Protocolar */}
          <div className="inline-flex p-1 bg-surface-container-low dark:bg-slate-800 rounded-xl border border-surface-container shadow-2xs self-start lg:self-auto">
            <button
              onClick={() => setActiveTab('actividades')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'actividades'
                  ? 'bg-white dark:bg-slate-900 text-[#0b2545] dark:text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              type="button"
            >
              <span className="material-symbols-outlined text-base">history</span>
              <span>Historial de Actividades</span>
              <span className="px-1.5 py-0.2 bg-[#c1121f] text-white rounded-full text-[10px] font-bold">
                {totalActividades}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('usuarios')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'usuarios'
                  ? 'bg-white dark:bg-slate-900 text-[#0b2545] dark:text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              type="button"
            >
              <span className="material-symbols-outlined text-base">manage_accounts</span>
              <span>Gestión de Usuarios</span>
            </button>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* PESTAÑA 1: HISTORIAL DE ACTIVIDADES                                        */}
      {/* ========================================================================= */}
      {activeTab === 'actividades' && (
        <div className="flex flex-col gap-4">
          {/* Barra de Filtros y Búsqueda */}
          <div className="p-3.5 bg-surface-container-lowest rounded-xl border border-surface-container shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-base">
                search
              </span>
              <input
                type="text"
                placeholder="Buscar por usuario, correo, descripción de documento..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-surface-container-low text-on-surface text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-[#0b2545]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={filtroModulo}
                onChange={(e) => setFiltroModulo(e.target.value)}
                className="bg-surface-container-low text-on-surface text-xs sm:text-sm px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none cursor-pointer"
                title="Filtrar por módulo"
              >
                <option value="all">Módulos (Todos)</option>
                <option value="EXPEDIDOS">Oficios Expedidos</option>
                <option value="RECIBIDOS">Documentos Recibidos</option>
                <option value="ACTAS">Actas de Graduación</option>
                <option value="DOCENTES">Docentes</option>
                <option value="AUXILIARES">Auxiliares de Cátedra</option>
                <option value="USUARIOS">Usuarios y Accesos</option>
                <option value="SISTEMA">Sistema / Login</option>
              </select>

              <select
                value={filtroAccion}
                onChange={(e) => setFiltroAccion(e.target.value)}
                className="bg-surface-container-low text-on-surface text-xs sm:text-sm px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none cursor-pointer"
                title="Filtrar por tipo de acción"
              >
                <option value="all">Acciones (Todas)</option>
                <option value="REGISTRO">Registró (+)</option>
                <option value="MODIFICACION">Modificó (✏️)</option>
                <option value="ELIMINACION">Eliminó (🗑️)</option>
                <option value="DESCARGA">Descargó (⬇️)</option>
              </select>

              <button
                onClick={fetchActividades}
                className="p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0"
                title="Refrescar historial"
                type="button"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
              </button>
            </div>
          </div>

          {/* Listado de Actividades */}
          {loadingActividades ? (
            <div className="py-12">
              <LoadingState message="Cargando registro de auditoría en tiempo real..." />
            </div>
          ) : actividades.length === 0 ? (
            <div className="py-6 px-4">
              <EmptyState
                title="No se encontraron actividades registradas"
                message={busqueda ? `No hay coincidencias para "${busqueda}".` : "Aún no se han registrado eventos en la bitácora del sistema."}
              />
            </div>
          ) : (
            <div className="bg-surface-container-lowest rounded-xl border border-surface-container shadow-2xs overflow-hidden">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {actividades.map((act) => {
                  const accionInfo = getAccionBadge(act.accion);
                  const isDelete = act.accion === 'ELIMINACION';

                  return (
                    <div
                      key={act.id_actividad}
                      className={`p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                        isDelete
                          ? 'bg-red-50/40 dark:bg-red-950/20 border-l-4 border-l-[#c1121f]'
                          : 'hover:bg-surface-container-low/50 border-l-4 border-l-transparent'
                      }`}
                    >
                      {/* Left: User & Action details */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {/* Avatar Inicial */}
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs ${
                            isDelete
                              ? 'bg-red-700 text-white'
                              : 'bg-[#0b2545] text-white'
                          }`}
                        >
                          {act.nombre_usuario?.charAt(0)?.toUpperCase() || 'U'}
                        </div>

                        <div className="flex flex-col min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-xs sm:text-sm text-on-surface">
                              {act.nombre_usuario}
                            </span>
                            <span className="text-[11px] text-on-surface-variant font-mono">
                              ({act.email_usuario})
                            </span>
                            {act.rol_usuario && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] uppercase font-bold tracking-wider bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                {act.rol_usuario}
                              </span>
                            )}
                            {act.carrera_nombre && (
                              <span className="text-[10px] text-on-surface-variant font-semibold">
                                · {act.carrera_nombre}
                              </span>
                            )}
                          </div>

                          {/* Descripción de la acción */}
                          <div className="text-xs sm:text-sm text-on-surface mt-1 leading-snug break-words">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider mr-2 border ${accionInfo.bg}`}
                            >
                              <span className="material-symbols-outlined text-xs">{accionInfo.icon}</span>
                              {accionInfo.label}
                            </span>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider mr-2 border ${getModuloBadge(
                                act.modulo
                              )}`}
                            >
                              {act.modulo}
                            </span>
                            <span className={isDelete ? 'font-semibold text-red-950 dark:text-red-200' : ''}>
                              {act.descripcion}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Timestamp & User action */}
                      <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800">
                        <div className="flex flex-col text-left md:text-right">
                          <span className="font-mono text-xs font-semibold text-[#0b2545] dark:text-[#c5a059]">
                            {formatearFechaBolivia(act.fecha_hora)}
                          </span>
                          <span className="text-[10px] text-on-surface-variant">
                            Hora oficial de Bolivia (BOT)
                          </span>
                        </div>

                        {/* Botón rápido para gestionar usuario si cometió una falta */}
                        {isDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('usuarios');
                              setBusquedaUsuario(act.email_usuario || act.nombre_usuario);
                            }}
                            className="px-2.5 py-1.5 bg-red-100 hover:bg-red-200 text-red-900 rounded-lg text-xs font-semibold flex items-center gap-1 border border-red-300 transition-colors cursor-pointer"
                            title="Ver y administrar a este usuario en el panel de cuentas"
                          >
                            <span className="material-symbols-outlined text-sm">person_cancel</span>
                            <span>Sancionar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA 2: GESTIÓN DE USUARIOS                                             */}
      {/* ========================================================================= */}
      {activeTab === 'usuarios' && (
        <div className="flex flex-col gap-4">
          {/* Barra de Filtros de Usuarios */}
          <div className="p-3.5 bg-surface-container-lowest rounded-xl border border-surface-container shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-base">
                search
              </span>
              <input
                type="text"
                placeholder="Buscar por nombre, correo, carrera o rol..."
                value={busquedaUsuario}
                onChange={(e) => setBusquedaUsuario(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-surface-container-low text-on-surface text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-[#0b2545]"
              />
            </div>

            <button
              onClick={fetchUsuarios}
              className="px-3 py-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant text-xs sm:text-sm font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 self-start md:self-auto cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-base">refresh</span>
              <span>Refrescar lista ({usuariosFiltrados.length})</span>
            </button>
          </div>

          {/* Listado de Cuentas */}
          {loadingUsuarios ? (
            <div className="py-12">
              <LoadingState message="Cargando cuentas de usuario..." />
            </div>
          ) : usuariosFiltrados.length === 0 ? (
            <div className="py-6 px-4">
              <EmptyState
                title="No se encontraron usuarios"
                message={busquedaUsuario ? `No hay usuarios que coincidan con "${busquedaUsuario}".` : "No hay usuarios registrados."}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {usuariosFiltrados.map((u) => {
                const isSelf = u.id_usuario === user?.id || u.id_usuario === user?.id_usuario;
                const isSuperAdmin = u.rol?.nombre === 'superadmin';

                return (
                  <div
                    key={u.id_usuario}
                    className={`p-4 rounded-xl bg-surface-container-lowest border transition-all flex flex-col justify-between gap-3 shadow-2xs ${
                      !u.activo
                        ? 'border-red-200 bg-red-50/20 opacity-80'
                        : 'border-surface-container hover:border-[#c5a059]/40'
                    }`}
                  >
                    <div>
                      {/* Cabecera del usuario */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#0b2545] to-[#15418c] text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-2xs">
                            {u.nombre?.charAt(0)?.toUpperCase() || 'U'}
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-bold text-sm text-on-surface truncate">
                              {u.nombre}
                            </h3>
                            <p className="text-xs text-on-surface-variant truncate font-mono">
                              {u.email}
                            </p>
                          </div>
                        </div>

                        {/* Badge de Verificación de Correo */}
                        {u.is_verified ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0"
                            title="El usuario verificó su correo electrónico real con el enlace de confirmación"
                          >
                            <span className="material-symbols-outlined text-xs text-emerald-600">verified</span>
                            Verificado
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 shrink-0"
                            title="El usuario aún no ha hecho clic en el enlace enviado a su correo"
                          >
                            <span className="material-symbols-outlined text-xs text-amber-600">mail</span>
                            Pendiente
                          </span>
                        )}
                      </div>

                      {/* Carrera y fecha */}
                      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-on-surface-variant">Carrera:</span>
                          <span className="font-medium text-on-surface truncate max-w-[180px]">
                            {u.carrera?.nombre || 'General'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-on-surface-variant">Registrado:</span>
                          <span className="font-mono text-[11px] text-on-surface-variant">
                            {formatearFechaBolivia(u.created_at)}
                          </span>
                        </div>
                      </div>

                      {/* Selector de Rol */}
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-on-surface-variant">Rol:</span>
                        <select
                          value={u.id_rol}
                          disabled={actionLoading || isSuperAdmin}
                          onChange={(e) => handleCambiarRol(u, e.target.value)}
                          className="text-xs font-semibold px-2 py-1 bg-surface-container-low text-on-surface rounded border border-slate-200 dark:border-slate-700 focus:outline-none cursor-pointer"
                        >
                          {roles.map((r) => (
                            <option key={r.id_rol} value={r.id_rol}>
                              {r.nombre.toUpperCase()} ({r.cargo})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Acciones de Cuenta (Activar/Desactivar & Eliminar) */}
                    <div className="mt-2 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      {/* Estado activo/inactivo */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={actionLoading || isSelf || isSuperAdmin}
                          onClick={() => handleToggleEstado(u)}
                          className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                            u.activo
                              ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                          } ${isSelf ? 'opacity-50 cursor-not-allowed' : ''}`}
                          title={isSelf ? 'No puedes desactivar tu propia cuenta' : 'Cambiar estado de acceso'}
                        >
                          <span className="material-symbols-outlined text-sm">
                            {u.activo ? 'lock_open' : 'lock'}
                          </span>
                          <span>{u.activo ? 'Activa' : 'Inactiva'}</span>
                        </button>
                      </div>

                      {/* Botón de Eliminación Definitiva */}
                      {!isSelf && !isSuperAdmin && (
                        <DeleteButton
                          onClick={() => setUserToDelete(u)}
                          title="Eliminar usuario infractor de la plataforma"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE CONFIRMACIÓN PARA ELIMINAR USUARIO INFRACTOR                     */}
      {/* ========================================================================= */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="modal-glass-card max-w-md w-full p-5 rounded-2xl border border-red-200 dark:border-red-900 shadow-2xl flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-950/80 text-red-700 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">person_remove</span>
              </div>
              <div>
                <h3 className="font-institutional-serif text-lg font-bold text-[#c1121f]">
                  Eliminar Usuario de la Plataforma
                </h3>
                <p className="text-xs text-on-surface-variant">Acción administrativa irreversible</p>
              </div>
            </div>

            <div className="bg-red-50/60 dark:bg-red-950/20 p-3.5 rounded-xl border border-red-200/80 text-xs text-red-950 dark:text-red-200 leading-relaxed">
              ¿Estás seguro de que deseas eliminar permanentemente al usuario{' '}
              <strong>"{userToDelete.nombre}"</strong> ({userToDelete.email}) de la plataforma?
              <br />
              <span className="text-[11px] text-red-800 dark:text-red-300 mt-1 block">
                Esta acción revocará de inmediato todo acceso a este sistema web y quedará registrada en el historial oficial de auditoría.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                disabled={actionLoading}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface-container hover:bg-surface-container-high transition-colors text-on-surface cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                disabled={actionLoading}
                className="btn-doc-fold-danger !py-2 !px-4 text-xs font-bold cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">delete_forever</span>
                <span>{actionLoading ? 'Eliminando...' : 'Eliminar definitivamente'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HistorialActividades;

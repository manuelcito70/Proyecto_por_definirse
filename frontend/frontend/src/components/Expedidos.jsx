import React, { useState, useEffect } from 'react';
import { useGestion } from '../context/GestionContext';
import { 
  getExpedidos, 
  getNextExpedidoNumber, 
  createExpedido, 
  updateExpedido, 
  deleteExpedido, 
  downloadFile,
  getRecibidos
} from '../services/api';
import EmptyState from './EmptyState';
import DeleteButton from './DeleteButton';
import { getFechaHoyBolivia } from '../utils/fechaBolivia';
import LoadingState from './LoadingState';
import SuccessModal from './SuccessModal';
import FileDropzone from './FileDropzone';
import EditorOficioModal from './EditorOficioModal';
import { getUserCarrera } from '../utils/carreraHelper';

const Expedidos = () => {
  const { gestion } = useGestion();
  const [expedidos, setExpedidos] = useState([]);
  const [nextNumber, setNextNumber] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filterEstado, setFilterEstado] = useState('all');
  const [filterCategoria, setFilterCategoria] = useState('all');
  const [successModalData, setSuccessModalData] = useState(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Modal State (Create / Edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [recibidosDisponibles, setRecibidosDisponibles] = useState([]);
  const [editorDoc, setEditorDoc] = useState(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [formData, setFormData] = useState({
    destinatario: '',
    asunto: '',
    descripcion: '',
    categoria: 'otro',
    fecha: getFechaHoyBolivia(),
    estado: 'completado',
    id_documento_respuesta: '',
    marcar_recibido_completado: true,
    contenido_html: '',
    archivo: null
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [list, nextData] = await Promise.all([
        getExpedidos({
          gestion,
          busqueda: busqueda || undefined,
          estado: filterEstado !== 'all' ? filterEstado : undefined,
          categoria: filterCategoria !== 'all' ? filterCategoria : undefined
        }),
        getNextExpedidoNumber(gestion)
      ]);
      setExpedidos(Array.isArray(list) ? list : []);
      setNextNumber((nextData && nextData.next) || 1);
    } catch (err) {
      console.error('Error cargando expedidos:', err);
      setExpedidos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    setCurrentPage(1);
  }, [gestion, filterEstado, filterCategoria]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchData();
  };

  const loadRecibidosParaRespuesta = async (extraDoc = null) => {
    try {
      const list = await getRecibidos({ gestion });
      const arr = Array.isArray(list) ? [...list] : [];
      if (extraDoc && !arr.some((r) => r.id === extraDoc.id)) {
        arr.unshift(extraDoc);
      }
      arr.sort((a, b) => {
        const score = (e) => (e === 'pendiente' ? 0 : e === 'en_curso' ? 1 : 2);
        return score(a.estado) - score(b.estado);
      });
      setRecibidosDisponibles(arr);
    } catch {
      setRecibidosDisponibles(extraDoc ? [extraDoc] : []);
    }
  };

  const handleOpenCreateModal = () => {
    setEditingId(null);
    setFormData({
      destinatario: '',
      asunto: '',
      descripcion: '',
      categoria: 'otro',
      fecha: getFechaHoyBolivia(),
      estado: 'completado',
      id_documento_respuesta: '',
      marcar_recibido_completado: true,
      contenido_html: '',
      archivo: null
    });
    setIsModalOpen(true);
    loadRecibidosParaRespuesta();
  };

  const handleOpenEditModal = (doc) => {
    setEditingId(doc.id);
    setFormData({
      destinatario: doc.destinatario || '',
      asunto: doc.asunto || '',
      descripcion: doc.descripcion || '',
      categoria: doc.categoria || 'otro',
      fecha: doc.fecha || getFechaHoyBolivia(),
      estado: doc.estado || 'completado',
      nro_oficio: doc.nro_oficio,
      id_documento_respuesta: doc.id_documento_respuesta || '',
      marcar_recibido_completado: doc.documento_responde ? doc.documento_responde.estado !== 'completado' : true,
      contenido_html: doc.contenido_html || '',
      archivo: null
    });
    setIsModalOpen(true);
    loadRecibidosParaRespuesta(doc.documento_responde || null);
  };

  const handleSelectRecibidoRespuesta = (recId) => {
    const rec = recibidosDisponibles.find((r) => r.id === recId);
    setFormData((prev) => ({
      ...prev,
      id_documento_respuesta: recId,
      destinatario: !prev.destinatario && rec?.remitente ? rec.remitente : prev.destinatario,
      asunto: !prev.asunto && rec?.asunto ? `Respuesta a: ${rec.asunto}` : prev.asunto,
      marcar_recibido_completado: rec ? rec.estado !== 'completado' : prev.marcar_recibido_completado
    }));
  };

  const handleOpenWordEditorFromForm = () => {
    const rec = recibidosDisponibles.find((r) => r.id === formData.id_documento_respuesta) || null;
    setEditorDoc({
      id: editingId || null,
      nro_oficio: editingId ? (formData.nro_oficio || editingId) : nextNumber,
      gestion,
      fecha: formData.fecha,
      destinatario: formData.destinatario,
      asunto: formData.asunto,
      descripcion: formData.descripcion,
      categoria: formData.categoria,
      contenido_html: formData.contenido_html,
      documento_responde: rec
    });
  };

  const handleSaveEditorDraft = async (html) => {
    if (!editorDoc) return false;
    if (!editorDoc.id) {
      setFormData((prev) => ({ ...prev, contenido_html: html }));
      setEditorDoc((prev) => (prev ? { ...prev, contenido_html: html } : prev));
      return true;
    }
    try {
      setSavingDraft(true);
      const updated = await updateExpedido(editorDoc.id, { contenido_html: html });
      setExpedidos((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      if (editingId === updated.id) {
        setFormData((prev) => ({ ...prev, contenido_html: html }));
      }
      setEditorDoc(updated);
      return true;
    } catch (err) {
      alert('Error al guardar borrador: ' + err.message);
      return false;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.destinatario || !formData.asunto) {
      alert('Por favor complete destinatario y asunto.');
      return;
    }

    try {
      setSubmitting(true);
      if (editingId) {
        await updateExpedido(editingId, {
          destinatario: formData.destinatario,
          asunto: formData.asunto,
          descripcion: formData.descripcion,
          categoria: formData.categoria,
          fecha: formData.fecha,
          estado: formData.estado,
          id_documento_respuesta: formData.id_documento_respuesta || null,
          marcar_recibido_completado: Boolean(formData.id_documento_respuesta && formData.marcar_recibido_completado),
          contenido_html: formData.contenido_html || undefined
        });
        setSuccessModalData({
          badge: `OFICIO Nº ${String(formData.nro_oficio || editingId).padStart(2, '0')} / ${gestion}`,
          title: '¡Oficio Actualizado con Éxito!',
          message: `Los cambios realizados al oficio dirigido a "${formData.destinatario}" se guardaron correctamente.`
        });
      } else {
        const data = new FormData();
        data.append('destinatario', formData.destinatario);
        data.append('asunto', formData.asunto);
        data.append('descripcion', formData.descripcion || '');
        data.append('categoria', formData.categoria || 'otro');
        data.append('fecha', formData.fecha);
        data.append('estado', formData.estado);
        data.append('gestion', gestion);
        if (formData.id_documento_respuesta) {
          data.append('id_documento_respuesta', formData.id_documento_respuesta);
          data.append('marcar_recibido_completado', String(Boolean(formData.marcar_recibido_completado)));
        }
        if (formData.contenido_html) {
          data.append('contenido_html', formData.contenido_html);
        }
        if (formData.archivo) {
          data.append('archivo', formData.archivo);
        }
        const created = await createExpedido(data);
        const folioReal = created?.nro_oficio || nextNumber;
        setSuccessModalData({
          badge: `OFICIO Nº ${String(folioReal).padStart(2, '0')} / ${gestion}`,
          title: '¡Oficio Emitido y Registrado!',
          message: `El oficio oficial dirigido a "${formData.destinatario}" fue registrado con correlativo asignado y custodia digital.`
        });
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      alert('Error al guardar oficio: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchivar = async (doc) => {
    try {
      await updateExpedido(doc.id, { estado: 'archivado' });
      fetchData();
    } catch (err) {
      alert('Error al archivar oficio: ' + err.message);
    }
  };

  const handleDesarchivar = async (doc) => {
    try {
      await updateExpedido(doc.id, { estado: 'completado' });
      fetchData();
    } catch (err) {
      alert('Error al desarchivar oficio: ' + err.message);
    }
  };

  const handleDelete = async (id, nro) => {
    if (!window.confirm(`¿Estás seguro de eliminar el oficio N.º ${nro}?`)) return;
    try {
      await deleteExpedido(id);
      fetchData();
    } catch (err) {
      alert('Error al eliminar: ' + err.message);
    }
  };

  // Pagination calculation
  const safeExpedidos = Array.isArray(expedidos) ? expedidos : [];
  const totalItems = safeExpedidos.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const currentExpedidos = safeExpedidos.slice(startIndex, startIndex + itemsPerPage);

  const getStatusBadge = (estado) => {
    switch (estado) {
      case 'completado':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            Completado
          </span>
        );
      case 'en_curso':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
            En curso
          </span>
        );
      case 'archivado':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-500"></span>
            Archivado
          </span>
        );
      case 'rechazado':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-red-800 border border-rose-300">
            <span className="material-symbols-outlined text-[13px]">cancel</span>
            Rechazado
          </span>
        );
      case 'pendiente':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-[#c1121f] border border-red-200">
            <span className="w-1.5 h-1.5 rounded-full bg-[#c1121f] animate-pulse"></span>
            Pendiente
          </span>
        );
    }
  };

  return (
    <div className="flex flex-col w-full gap-y-space-lg">
      {/* Breadcrumb & Top Bar Meta */}
      <div className="flex flex-wrap items-center justify-between gap-space-sm">
        <nav className="flex items-center gap-space-xs text-on-surface-variant font-caption text-caption">
          <span className="hover:text-primary transition-colors cursor-pointer">Gestión documental</span>
          <span className="material-symbols-outlined text-sm">chevron_right</span>
          <span className="font-bold text-[#c1121f]">Documentos expedidos</span>
        </nav>
      </div>

      {/* Page Header Title & Main Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
        <div className="flex items-start gap-3">
          <div className="w-1.5 h-12 bg-[#c1121f] rounded-full hidden sm:block mt-1 shadow-sm"></div>
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-space-xs">
              <span className="font-label-badge text-caption tracking-widest text-[#c1121f] uppercase font-bold">
                Dirección de Carrera · Módulo 01
              </span>
              <span className="text-outline-variant">•</span>
              <span className="font-label-code text-[11px] text-[#0b2545] font-semibold uppercase">
                Registro Legal de Oficios
              </span>
            </div>
            <h1 className="font-institutional-serif text-[28px] md:text-[34px] text-[#0b2545] font-bold tracking-tight leading-tight">
              Documentos Expedidos
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant">
              Oficios elaborados en dirección y remitidos a otras dependencias bajo estricto consecutivo anual.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-space-sm self-start sm:self-auto bg-surface-container-lowest p-1.5 rounded-xl border border-surface-container shadow-xs">
          <div className="hidden sm:flex flex-col text-right px-2">
            <span className="font-label-code text-[10px] text-on-surface-variant uppercase font-semibold">
              Serie Vigente
            </span>
            <span className="font-label-code text-xs font-bold text-[#c1121f]">
              OF-FINI/{gestion}
            </span>
          </div>
          <button 
            className="btn-doc-fold" 
            onClick={handleOpenCreateModal}
            type="button"
          >
            <span className="material-symbols-outlined text-base">add_circle</span>
            <span>Nuevo oficio</span>
          </button>
        </div>
      </div>

      {/* Correlative Running Tracker Card */}
      <div className="relative overflow-hidden bg-surface-container-lowest rounded-2xl p-4 sm:p-space-lg shadow-sm border border-surface-container flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 sm:gap-space-lg">
        {/* Franjas geométricas y acento superior */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0b2545] via-[#c5a059] to-[#c1121f]"></div>
        <div className="absolute -right-8 -top-12 w-48 h-48 bg-[#c1121f]/5 rounded-full blur-2xl pointer-events-none"></div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-space-lg w-full min-w-0">
          {/* Big Correlative Block */}
          <div className="flex flex-col items-center justify-center bg-surface-container-low px-space-lg py-space-sm rounded-xl min-w-[120px] border border-slate-200/60 shadow-2xs">
            <span className="font-caption text-caption uppercase tracking-wider text-on-surface-variant font-bold">
              Próximo oficio
            </span>
            <span className="font-correlative-counter text-correlative-counter text-[#c1121f] font-bold tracking-tight">
              #{String(nextNumber).padStart(2, '0')}
            </span>
            <span className="font-label-code text-[11px] text-[#0b2545] font-bold font-mono">
              FINI-SIS/{gestion}
            </span>
          </div>

          {/* Descriptive Information */}
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-space-xs flex-wrap">
              <span className="font-institutional-serif text-lg md:text-xl text-[#0b2545] font-bold">
                Gestión {gestion} · Numeración correlativa oficial
              </span>
              <span className="inline-flex items-center gap-1 bg-[#0b2545]/10 px-2.5 py-0.5 rounded-full text-xs font-bold text-[#0b2545] border border-[#0b2545]/20">
                <span className="material-symbols-outlined text-xs text-[#c1121f]">lock</span>
                Consecutivo estricto
              </span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed max-w-xl">
              Correlativo legal único, ordenado de uno en uno y sin repeticiones. Último oficio expedido registrado: {' '}
              <span className="font-label-code font-bold text-[#c1121f] bg-red-50 border border-red-200 px-1.5 py-0.2 rounded">
                #{nextNumber > 1 ? String(nextNumber - 1).padStart(2, '0') : '00'}
              </span>.
            </p>
          </div>
        </div>

        {/* Historical Reference Box */}
        <div className="w-full lg:w-auto flex flex-col justify-between bg-surface-container-low p-3 sm:p-space-md rounded-xl max-w-full lg:max-w-xs border border-slate-200/70">
          <div className="flex items-center justify-between gap-space-xs text-[#0b2545] mb-1">
            <span className="font-institutional-serif text-xs uppercase tracking-wider font-bold">
              Cierre anual inmutable
            </span>
            <span className="material-symbols-outlined text-sm text-[#c5a059]">inventory_2</span>
          </div>
          <p className="font-caption text-caption text-on-surface-variant leading-snug">
            El archivo de correspondencia de cada año se preserva bajo norma de no repudio. Cada ciclo restablece la serie numérica en <strong className="text-[#0b2545]">#01</strong>.
          </p>
        </div>
      </div>

      {/* Main Document Table Container */}
      <div className="flex flex-col bg-surface-container-lowest rounded-2xl shadow-sm border border-surface-container overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-[#0b2545] via-[#c5a059] to-[#c1121f]"></div>

        {/* Card Head: Title, Search & Filters */}
        <div className="p-space-lg flex flex-col gap-space-md border-b border-surface-container">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
            <div className="flex items-center gap-2">
              <div className="h-5 w-1 bg-[#c1121f] rounded-full"></div>
              <h2 className="font-institutional-serif text-lg md:text-xl font-bold text-[#0b2545]">
                Archivo Oficial de Correspondencia
              </h2>
            </div>
            <div className="flex items-center gap-space-xs text-on-surface-variant font-label-code text-[11px] bg-surface-container-low px-2.5 py-1 rounded border border-surface-container">
              <span className="material-symbols-outlined text-sm text-[#0b2545]">schedule</span>
              <span>{expedidos.length} oficios registrados en Gestión {gestion}</span>
            </div>
          </div>

          {/* Filter Controls Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-space-sm">
            {/* Search Input */}
            <form onSubmit={handleSearchSubmit} className="relative flex-1">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-on-surface-variant">
                <span className="material-symbols-outlined text-lg">search</span>
              </span>
              <input 
                className="w-full pl-10 pr-12 py-2.5 bg-surface-container-low rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:bg-surface-container-lowest focus:ring-2 focus:ring-[#0b2545]/20 focus:outline-none transition-all border border-slate-200/80" 
                placeholder="Buscar por asunto, destinatario o descripción..." 
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
              <span className="hidden sm:flex absolute inset-y-0 right-0 items-center pr-3 pointer-events-none text-outline-variant font-label-code text-caption">
                Enter ↵
              </span>
            </form>

            {/* Filter Controls */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <div className="relative">
                <select 
                  className="appearance-none bg-surface-container-low pl-3 pr-8 py-2.5 rounded-lg font-body-sm text-body-sm font-medium text-on-surface hover:bg-surface-container focus:outline-none focus:ring-2 focus:ring-[#0b2545]/20 cursor-pointer border border-slate-200/80"
                  value={filterCategoria}
                  onChange={(e) => setFilterCategoria(e.target.value)}
                  title="Filtrar por categoría"
                >
                  <option value="all">Todas las categorías</option>
                  <option value="carta">Carta</option>
                  <option value="solicitud">Solicitud</option>
                  <option value="informe">Informe</option>
                  <option value="memorandum">Memorándum</option>
                  <option value="otro">Otro</option>
                </select>
                <span className="material-symbols-outlined pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant">
                  category
                </span>
              </div>

              <div className="relative">
                <select 
                  className="appearance-none bg-surface-container-low pl-3 pr-8 py-2.5 rounded-lg font-body-sm text-body-sm font-medium text-on-surface hover:bg-surface-container focus:outline-none focus:ring-2 focus:ring-[#0b2545]/20 cursor-pointer border border-slate-200/80"
                  value={filterEstado}
                  onChange={(e) => setFilterEstado(e.target.value)}
                >
                  <option value="all">Todos los estados</option>
                  <option value="completado">Completado</option>
                  <option value="en_curso">En curso</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="rechazado">Rechazado</option>
                  <option value="archivado">Archivado</option>
                </select>
                <span className="material-symbols-outlined pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant">
                  filter_list
                </span>
              </div>
              <button 
                onClick={fetchData}
                className="p-2.5 bg-surface-container-low hover:bg-surface-container text-on-surface-variant rounded-lg transition-colors flex items-center justify-center border border-slate-200/80 cursor-pointer" 
                title="Refrescar lista"
                type="button"
              >
                <span className="material-symbols-outlined text-lg leading-none">refresh</span>
              </button>
            </div>
          </div>
        </div>

        {/* Responsive Table Wrapper with Institutional Theme */}
        {loading ? (
          <div className="py-12 px-4">
            <LoadingState message={`Sincronizando oficios expedidos (${gestion})...`} />
          </div>
        ) : currentExpedidos.length === 0 ? (
          <div className="py-6 px-4 w-full max-w-full overflow-hidden">
            <EmptyState
              title={`No se encontraron oficios expedidos en ${gestion}`}
              message={busqueda ? `No hay oficios que coincidan con la búsqueda "${busqueda}".` : "No existen oficios registrados para la gestión seleccionada."}
              actionText="Emitir nuevo oficio"
              onAction={handleOpenCreateModal}
            />
          </div>
        ) : (
          <>
            {/* Vista en tarjetas para móvil (sin scroll horizontal) */}
            <div className="md:hidden divide-y divide-slate-200/70">
              {currentExpedidos.map((doc) => (
                <div key={doc.id} className="p-3.5 flex flex-col gap-2.5 bg-surface-container-lowest">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`font-label-code text-xs font-bold px-2 py-0.5 rounded border whitespace-nowrap ${
                        doc.estado === 'pendiente' || doc.estado === 'rechazado'
                          ? 'bg-red-50 text-[#c1121f] border-red-200'
                          : 'bg-slate-100 text-[#0b2545] border-slate-200'
                      }`}>
                        #{String(doc.nro_oficio).padStart(2, '0')} / {doc.gestion}
                      </span>
                      <span className="font-label-code text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border border-slate-200 bg-surface-container-high text-[#0b2545]">
                        {doc.categoria || 'otro'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-on-surface-variant">{doc.fecha}</span>
                  </div>

                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0b2545] truncate">Para: {doc.destinatario}</div>
                    <div className="text-sm font-medium text-on-surface mt-0.5 leading-snug">{doc.asunto}</div>
                    {doc.documento_responde && (
                      <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold max-w-full">
                        <span className="material-symbols-outlined text-xs shrink-0">reply</span>
                        <span className="truncate">
                          Responde a Recibido #{String(doc.documento_responde.nro_recibido).padStart(2, '0')}/{doc.documento_responde.gestion || doc.gestion} ({doc.documento_responde.remitente})
                        </span>
                      </div>
                    )}
                    {doc.descripcion && (
                      <div className="font-caption text-[11px] text-on-surface-variant mt-0.5 line-clamp-1">
                        {doc.descripcion}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <div>{getStatusBadge(doc.estado)}</div>

                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => setEditorDoc(doc)}
                        className="p-1.5 rounded-md text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                        title="Redactar / Editar como Word oficial"
                        type="button"
                      >
                        <span className="material-symbols-outlined text-base">edit_document</span>
                      </button>
                      {doc.archivo_path ? (
                        <button
                          onClick={() => downloadFile(`/expedidos/${doc.id}/download`, doc.nombre_archivo || 'oficio.pdf')}
                          className="p-1.5 rounded-md text-[#0b2545] hover:bg-surface-container transition-colors cursor-pointer"
                          title="Descargar PDF"
                          type="button"
                        >
                          <span className="material-symbols-outlined text-lg">download</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-outline italic mr-1">Sin archivo</span>
                      )}
                      {doc.estado === 'completado' && (
                        <button
                          onClick={() => handleArchivar(doc)}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-surface-container hover:text-[#0b2545] transition-colors cursor-pointer"
                          title="Archivar oficio"
                          type="button"
                        >
                          <span className="material-symbols-outlined text-base">archive</span>
                        </button>
                      )}
                      {doc.estado === 'archivado' && (
                        <button
                          onClick={() => handleDesarchivar(doc)}
                          className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                          title="Desarchivar"
                          type="button"
                        >
                          <span className="material-symbols-outlined text-base">unarchive</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleOpenEditModal(doc)}
                        className="p-1.5 rounded-md text-on-surface-variant hover:bg-surface-container hover:text-[#c1121f] transition-colors cursor-pointer"
                        title="Editar oficio"
                        type="button"
                      >
                        <span className="material-symbols-outlined text-base">edit</span>
                      </button>
                      <DeleteButton
                        onClick={() => handleDelete(doc.id, doc.nro_oficio)}
                        title="Eliminar oficio"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Vista en tabla para tablet/desktop */}
            <div className="hidden md:block overflow-x-auto w-full max-w-full min-w-0">
              <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0b2545] text-white font-caption text-[11px] uppercase tracking-wider">
                  <th className="py-3 px-space-md font-bold">N.° de Oficio</th>
                  <th className="py-3 px-space-sm font-bold">Gestión</th>
                  <th className="py-3 px-space-sm font-bold">Fecha</th>
                  <th className="py-3 px-space-sm font-bold">Categoría</th>
                  <th className="py-3 px-space-md font-bold min-w-[280px]">Asunto</th>
                  <th className="py-3 px-space-md font-bold">Destinatario</th>
                  <th className="py-3 px-space-sm font-bold">Estado</th>
                  <th className="py-3 px-space-md font-bold">Documento</th>
                  <th className="py-3 px-space-md font-bold text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-on-surface font-body-sm text-body-sm">
                {currentExpedidos.map((doc, idx) => (
                  <tr 
                    key={doc.id} 
                    className={`hover:bg-surface-container-low/60 transition-colors group ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-surface-container-lowest'
                    }`}
                  >
                    <td className="py-3.5 px-space-md font-label-code text-label-code font-bold">
                      <span className={`px-2 py-0.5 rounded border ${
                        doc.estado === 'pendiente' || doc.estado === 'rechazado'
                          ? 'bg-red-50 text-[#c1121f] border-red-200'
                          : 'bg-slate-100 text-[#0b2545] border-slate-200'
                      }`}>
                        #{String(doc.nro_oficio).padStart(2, '0')}
                      </span>
                    </td>
                    <td className="py-3.5 px-space-sm font-label-code text-label-code text-on-surface-variant font-semibold">
                      {doc.gestion}
                    </td>
                    <td className="py-3.5 px-space-sm font-mono text-xs text-on-surface-variant">
                      {doc.fecha}
                    </td>
                    <td className="py-3.5 px-space-sm whitespace-nowrap">
                      <span className="font-label-code text-[11px] font-bold uppercase px-2 py-0.5 rounded border border-slate-200 bg-surface-container-high text-[#0b2545]">
                        {doc.categoria || 'otro'}
                      </span>
                    </td>
                    <td className="py-3.5 px-space-md">
                      <div className="flex flex-col">
                        <span className="font-semibold text-on-surface group-hover:text-[#0b2545] transition-colors">
                          {doc.asunto}
                        </span>
                        {doc.documento_responde && (
                          <span className="mt-1 inline-flex items-center gap-1 self-start px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold">
                            <span className="material-symbols-outlined text-xs">reply</span>
                            <span>
                              Responde a Recibido #{String(doc.documento_responde.nro_recibido).padStart(2, '0')}/{doc.documento_responde.gestion || doc.gestion} · {doc.documento_responde.remitente}
                            </span>
                          </span>
                        )}
                        {doc.descripcion && (
                          <span className="font-caption text-caption text-on-surface-variant line-clamp-1">
                            {doc.descripcion}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-space-md font-semibold text-[#0b2545]">
                      {doc.destinatario}
                    </td>
                    <td className="py-3.5 px-space-sm">
                      {getStatusBadge(doc.estado)}
                    </td>
                    <td className="py-3.5 px-space-md">
                      {doc.archivo_path ? (
                        <button 
                          onClick={() => downloadFile(`/expedidos/${doc.id}/download`, doc.nombre_archivo || 'oficio.pdf')}
                          className="inline-flex items-center gap-1.5 text-[#0b2545] hover:text-[#c1121f] font-body-sm text-body-sm font-bold transition-colors cursor-pointer"
                          title="Descargar o abrir escaneo digital"
                          type="button"
                        >
                          <span className="material-symbols-outlined text-base">download</span>
                          <span>Descargar PDF</span>
                        </button>
                      ) : (
                        <span className="font-caption text-caption text-outline italic">Sin archivo</span>
                      )}
                    </td>
                    <td className="py-3.5 px-space-md text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          onClick={() => setEditorDoc(doc)}
                          className="p-1.5 rounded-md text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                          title="Redactar / Editar como Word oficial"
                          type="button"
                        >
                          <span className="material-symbols-outlined text-base">edit_document</span>
                        </button>
                        {doc.estado === 'completado' && (
                          <button
                            onClick={() => handleArchivar(doc)}
                            className="p-1.5 rounded-md text-slate-600 hover:bg-surface-container hover:text-[#0b2545] transition-colors cursor-pointer"
                            title="Archivar oficio en resguardo"
                            type="button"
                          >
                            <span className="material-symbols-outlined text-base">archive</span>
                          </button>
                        )}
                        {doc.estado === 'archivado' && (
                          <button
                            onClick={() => handleDesarchivar(doc)}
                            className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                            title="Desarchivar (volver a completado)"
                            type="button"
                          >
                            <span className="material-symbols-outlined text-base">unarchive</span>
                          </button>
                        )}
                        <button 
                          onClick={() => handleOpenEditModal(doc)}
                          className="p-1.5 rounded-md text-on-surface-variant hover:bg-surface-container hover:text-[#c1121f] transition-colors cursor-pointer" 
                          title="Editar oficio"
                          type="button"
                        >
                          <span className="material-symbols-outlined text-base">edit</span>
                        </button>
                        <DeleteButton
                          onClick={() => handleDelete(doc.id, doc.nro_oficio)}
                          title="Eliminar oficio"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}

        {/* Table Footer: Pagination & Records Tracker */}
        <div className="p-space-md bg-surface-container-low/40 flex flex-col sm:flex-row items-center justify-between gap-space-sm border-t border-slate-200/60">
          <span className="font-body-sm text-body-sm text-on-surface-variant">
            Mostrando <span className="font-bold text-[#0b2545]">{totalItems > 0 ? startIndex + 1 : 0}–{Math.min(startIndex + itemsPerPage, totalItems)}</span> de <span className="font-bold text-[#0b2545]">{totalItems}</span> oficios registrados
          </span>
          
          {/* Pagination Buttons */}
          <div className="flex items-center gap-1">
            <button 
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high transition-colors disabled:opacity-40 cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-base">chevron_left</span>
            </button>
            
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
              <button
                key={page}
                onClick={() => setCurrentPage(page)}
                className={`w-8 h-8 flex items-center justify-center rounded-lg font-body-sm text-body-sm font-bold transition-colors cursor-pointer ${
                  currentPage === page 
                    ? 'bg-[#0b2545] text-white shadow-xs' 
                    : 'text-on-surface hover:bg-surface-container-high'
                }`}
                type="button"
              >
                {page}
              </button>
            ))}

            <button 
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high transition-colors disabled:opacity-40 cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-base">chevron_right</span>
            </button>
          </div>
        </div>
      </div>

      {/* Status Legend Bar */}
      <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-wrap items-center justify-between gap-space-md border border-surface-container">
        <div className="flex items-center gap-space-xs text-[#0b2545] font-caption text-caption uppercase tracking-wider font-bold">
          <span className="material-symbols-outlined text-base text-[#c1121f]">policy</span>
          <span>Normativa y Estados Oficiales:</span>
        </div>
        <div className="flex flex-wrap items-center gap-space-lg font-body-sm text-body-sm">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              <span className="material-symbols-outlined text-xs">check_circle</span>
              Completado
            </span>
            <span className="text-on-surface-variant font-caption text-caption">Trámite concluido / archivado</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
              <span className="material-symbols-outlined text-xs">sync</span>
              En curso
            </span>
            <span className="text-on-surface-variant font-caption text-caption">En revisión / tratamiento</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-50 text-[#c1121f] border border-red-200">
              <span className="material-symbols-outlined text-xs">error</span>
              Pendiente
            </span>
            <span className="text-on-surface-variant font-caption text-caption">Aún se espera respuesta</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-red-800 border border-rose-300">
              <span className="material-symbols-outlined text-xs">cancel</span>
              Rechazado
            </span>
            <span className="text-on-surface-variant font-caption text-caption">Oficio devuelto o rechazado</span>
          </div>
        </div>
      </div>

      {/* MODAL: REGISTRO DE NUEVO OFICIO (HIGH-FIDELITY UAGRM FINI - EFECTO CRISTAL) */}
      {isModalOpen && (
        <div 
          className="fixed inset-0 z-[100] overflow-y-auto flex items-start justify-center p-3 sm:p-5 pt-16 sm:pt-20 pb-12 modal-glass-backdrop transition-all duration-300" 
          onClick={() => !submitting && setIsModalOpen(false)}
        >
          <div 
            aria-labelledby="modal-title" 
            aria-modal="true" 
            className="relative w-full max-w-2xl modal-glass-card rounded-2xl overflow-hidden transform transition-all flex flex-col max-h-[calc(100vh-100px)] animate-in fade-in zoom-in-95 duration-200 mt-2 sm:mt-4" 
            onClick={(e) => e.stopPropagation()} 
            role="dialog"
          >
            {/* Modal Top Branding Bar con Efecto Cristal */}
            <div className="modal-glass-header px-6 py-4 flex items-center justify-between text-white relative shrink-0">
              <div className="flex items-center space-x-3 z-10">
                <div className="w-10 h-10 rounded-xl modal-glass-badge flex items-center justify-center text-[#c5a059] shadow-inner">
                  <span className="material-symbols-outlined text-xl">description</span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-institutional-serif text-base font-bold tracking-wide text-white" id="modal-title">
                      {editingId ? 'Modificar Oficio Expedido' : 'Registro de Nuevo Oficio'}
                    </h2>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#c1121f] text-white border border-white/20 tracking-wider">
                      GESTIÓN {gestion}
                    </span>
                  </div>
                  <p className="text-[11px] text-white/70">Dirección de {getUserCarrera()} — FINI UAGRM</p>
                </div>
              </div>

              {/* Close Button */}
              <button 
                aria-label="Cerrar modal" 
                className="text-white/70 hover:text-white modal-glass-badge hover:bg-white/20 p-2 rounded-xl transition-all duration-150 cursor-pointer" 
                onClick={() => !submitting && setIsModalOpen(false)}
                type="button"
              >
                <span className="material-symbols-outlined text-base leading-none block">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              {/* Correlative Assigned Banner con Toque de Cristal */}
              <div className="relative overflow-hidden modal-glass-inner-card rounded-xl p-4 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center space-x-3.5">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#091a32] to-[#15418c] text-[#c5a059] flex items-center justify-center text-lg shadow-md shrink-0 font-bold font-mono border border-[#c5a059]/40">
                      #
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        {editingId ? 'Oficio Registrado' : 'Correlativo Asignado'}
                      </span>
                      <span className="text-xl font-label-code font-bold text-[#0b2545] tracking-tight">
                        Oficio N.° {editingId ? String(formData.nro_oficio || editingId).padStart(2, '0') : String(nextNumber).padStart(2, '0')}{' '}
                        <span className="text-[#c1121f]">/</span> {gestion}
                      </span>
                    </div>
                  </div>

                  <div className="inline-flex items-center self-start sm:self-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shadow-2xs backdrop-blur-xs">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span className="material-symbols-outlined text-xs text-emerald-600 dark:text-emerald-400">lock</span>
                    <span>Consecutivo Legal</span>
                  </div>
                </div>
              </div>

              {/* Main Form Elements */}
              <form className="space-y-4" onSubmit={handleSubmit}>
                {/* Field: Destinatario with quick suggestions chips */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1" htmlFor="destinatario-input">
                      Destinatario <span className="text-[#c1121f]">*</span>
                    </label>
                    <span className="text-[11px] text-slate-400 font-medium">Autoridad o Unidad</span>
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <span className="material-symbols-outlined text-lg">corporate_fare</span>
                    </div>
                    <input 
                      className="modal-glass-input w-full pl-10 pr-4 py-2.5 rounded-xl text-sm font-medium text-slate-800 placeholder-slate-400 outline-none" 
                      id="destinatario-input" 
                      placeholder="Ej: DADSA, Decanato FINI, Consejo Facultativo..." 
                      required 
                      type="text"
                      value={formData.destinatario}
                      onChange={(e) => setFormData({ ...formData, destinatario: e.target.value })}
                    />
                  </div>

                  {/* Quick Selection Tags */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-[11px] font-semibold text-slate-400 mr-1">Frecuentes:</span>
                    {['DADSA', 'Decanato FINI', 'Consejo Facultativo', 'Vicedecanatura', 'CPD'].map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setFormData({ ...formData, destinatario: item })}
                        className={`text-[11px] px-2.5 py-1 rounded-md border transition-colors font-semibold cursor-pointer ${
                          formData.destinatario === item
                            ? 'bg-[#0b2545] text-white border-[#0b2545]'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Field: Respuesta a Documento Recibido */}
                <div className="p-3.5 rounded-xl modal-glass-inner-card space-y-2.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5" htmlFor="respuesta-recibido-select">
                      <span className="material-symbols-outlined text-base text-blue-700">reply</span>
                      <span>Responde a Documento Recibido</span>
                    </label>
                    <span className="text-[11px] text-slate-400 font-medium">Opcional</span>
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-blue-700">
                      <span className="material-symbols-outlined text-lg">mark_email_read</span>
                    </div>
                    <select
                      id="respuesta-recibido-select"
                      className="modal-glass-input w-full pl-10 pr-8 py-2.5 rounded-xl text-sm font-medium text-slate-800 outline-none appearance-none cursor-pointer"
                      value={formData.id_documento_respuesta}
                      onChange={(e) => handleSelectRecibidoRespuesta(e.target.value)}
                    >
                      <option value="">— Ninguno (Oficio nuevo independiente) —</option>
                      {recibidosDisponibles.map((rec) => {
                        const nroRec = String(rec.nro_recibido || 'S/N').padStart(2, '0');
                        const estadoLabel = rec.estado === 'pendiente' ? 'PENDIENTE' : rec.estado === 'en_curso' ? 'EN CURSO' : rec.estado?.toUpperCase() || '';
                        return (
                          <option key={rec.id} value={rec.id}>
                            [{estadoLabel}] Rec. #{nroRec}/{rec.gestion || gestion} — {rec.remitente} — {rec.asunto}
                          </option>
                        );
                      })}
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400">
                      <span className="material-symbols-outlined text-base">expand_more</span>
                    </div>
                  </div>
                  {formData.id_documento_respuesta && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={formData.marcar_recibido_completado}
                        onChange={(e) => setFormData({ ...formData, marcar_recibido_completado: e.target.checked })}
                        className="accent-[#0b2545]"
                      />
                      <span>Al guardar como <b>Completado</b>, marcar el documento recibido como <b>Completado / Respondido</b></span>
                    </label>
                  )}
                </div>

                {/* Field: Asunto Principal */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5" htmlFor="asunto-input">
                    Asunto Principal <span className="text-[#c1121f]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <span className="material-symbols-outlined text-lg">description</span>
                    </div>
                    <input 
                      className="modal-glass-input w-full pl-10 pr-4 py-2.5 rounded-xl text-sm font-semibold text-slate-800 placeholder-slate-400 outline-none" 
                      id="asunto-input" 
                      placeholder="Título descriptivo o referencia resumida del trámite..." 
                      required 
                      type="text"
                      value={formData.asunto}
                      onChange={(e) => setFormData({ ...formData, asunto: e.target.value })}
                    />
                  </div>
                </div>

                {/* Row: Category selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5" htmlFor="categoria-select">
                      Categoría del Oficio <span className="text-[#c1121f]">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#0b2545]">
                        <span className="material-symbols-outlined text-lg">folder_open</span>
                      </div>
                      <select 
                        className="modal-glass-input w-full pl-10 pr-8 py-2.5 rounded-xl text-sm font-semibold text-slate-800 outline-none appearance-none cursor-pointer" 
                        id="categoria-select"
                        value={formData.categoria}
                        onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
                        required
                      >
                        <option value="carta">Carta</option>
                        <option value="solicitud">Solicitud</option>
                        <option value="informe">Informe</option>
                        <option value="memorandum">Memorándum</option>
                        <option value="otro">Otro</option>
                      </select>
                      <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400">
                        <span className="material-symbols-outlined text-base">expand_more</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5" htmlFor="estado-select">
                      Estado del Trámite <span className="text-[#c1121f]">*</span>
                    </label>
                    <div className="relative">
                      <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${
                        formData.estado === 'rechazado'
                          ? 'text-red-700'
                          : formData.estado === 'pendiente'
                          ? 'text-[#c1121f]'
                          : formData.estado === 'en_curso'
                          ? 'text-amber-600'
                          : formData.estado === 'archivado'
                          ? 'text-slate-500'
                          : 'text-emerald-600'
                      }`}>
                        <span className="material-symbols-outlined text-lg">
                          {formData.estado === 'rechazado'
                            ? 'cancel'
                            : formData.estado === 'pendiente'
                            ? 'error'
                            : formData.estado === 'en_curso'
                            ? 'sync'
                            : formData.estado === 'archivado'
                            ? 'archive'
                            : 'check_circle'}
                        </span>
                      </div>
                      <select 
                        className="modal-glass-input w-full pl-10 pr-8 py-2.5 rounded-xl text-sm font-semibold text-slate-800 outline-none appearance-none cursor-pointer" 
                        id="estado-select"
                        value={formData.estado}
                        onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
                      >
                        <option value="completado">Completado (Listo para despacho)</option>
                        <option value="en_curso">En curso / Revisión preliminar</option>
                        <option value="pendiente">Pendiente de firma directiva</option>
                        <option value="rechazado">Rechazado / Devuelto</option>
                        <option value="archivado">Archivado en resguardo</option>
                      </select>
                      <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400">
                        <span className="material-symbols-outlined text-base">expand_more</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Row: Date Picker */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5" htmlFor="fecha-input">
                    Fecha de Emisión <span className="text-[#c1121f]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#0b2545]">
                      <span className="material-symbols-outlined text-lg">calendar_today</span>
                    </div>
                    <input 
                      className="modal-glass-input w-full pl-10 pr-3 py-2.5 rounded-xl text-sm font-medium text-slate-800 outline-none" 
                      id="fecha-input" 
                      type="date"
                      value={formData.fecha}
                      onChange={(e) => setFormData({ ...formData, fecha: e.target.value })}
                      required
                    />
                  </div>
                </div>

                {/* Field: Detalle / Resumen */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700" htmlFor="resumen-textarea">
                      Detalle / Resumen del Contenido
                    </label>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {formData.descripcion ? `${formData.descripcion.length}/500 car.` : 'Max. 500 car.'}
                    </span>
                  </div>
                  <textarea 
                    className="modal-glass-input w-full px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-800 placeholder-slate-400 outline-none resize-none" 
                    id="resumen-textarea" 
                    placeholder="Descripción adicional del documento remitido, antecedentes, códigos de seguimiento o referencias anexas..." 
                    rows="3"
                    maxLength={500}
                    value={formData.descripcion}
                    onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                  ></textarea>
                </div>

                {/* Field: Digitalización con FileDropzone */}
                <div>
                  <FileDropzone
                    file={formData.archivo}
                    onFileChange={(file) => setFormData({ ...formData, archivo: file })}
                    label="Digitalización (PDF Opcional)"
                    hint="PDF/A hasta 20 MB"
                  />
                </div>

                {/* Institutional Trust Badge */}
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-amber-900 text-xs">
                  <span className="material-symbols-outlined text-amber-600 mt-0.5 text-base">shield</span>
                  <p className="text-[11px] leading-relaxed text-amber-900/90 font-medium">
                    Al confirmar, este oficio se registrará en el libro digital de correspondencia de la <b>UAGRM - Sede Ichilo</b> con folio legal único <b>#{editingId ? String(formData.nro_oficio || editingId).padStart(2, '0') : String(nextNumber).padStart(2, '0')}</b>.
                  </p>
                </div>

                {/* Modal Footer */}
                <footer className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-space-sm">
                  <div className="flex items-center gap-2">
                    <button 
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold uppercase tracking-wider transition cursor-pointer" 
                      disabled={submitting}
                      onClick={() => setIsModalOpen(false)}
                      type="button"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleOpenWordEditorFromForm}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-blue-600/30 bg-blue-50 text-blue-800 hover:bg-blue-700 hover:text-white text-xs font-bold uppercase tracking-wider transition cursor-pointer"
                      title="Abrir en editor tipo Word con formato oficial"
                    >
                      <span className="material-symbols-outlined text-base">edit_document</span>
                      <span>Word Editable</span>
                    </button>
                  </div>
                  <button 
                    className="group relative inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-white bg-gradient-to-r from-[#c1121f] to-[#9e0c18] hover:shadow-lg transition-all cursor-pointer disabled:opacity-50 border border-white/20" 
                    disabled={submitting}
                    type="submit"
                  >
                    <span className="material-symbols-outlined text-base">
                      done_all
                    </span>
                    <span>
                      {submitting 
                        ? 'Guardando...' 
                        : editingId 
                          ? 'Guardar Cambios' 
                          : `Guardar y Asignar #${String(nextNumber).padStart(2, '0')}`}
                    </span>
                  </button>
                </footer>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Editor Oficial Tipo Word */}
      <EditorOficioModal
        isOpen={!!editorDoc}
        doc={editorDoc}
        onClose={() => setEditorDoc(null)}
        onSaveDraft={handleSaveEditorDraft}
        savingDraft={savingDraft}
      />

      {/* Modal de Éxito con Animación Lordicon */}
      <SuccessModal
        isOpen={!!successModalData}
        onClose={() => setSuccessModalData(null)}
        title={successModalData?.title}
        badge={successModalData?.badge}
        message={successModalData?.message}
      />
    </div>
  );
};

export default Expedidos;

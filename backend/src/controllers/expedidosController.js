const path = require('path');
const { esErrorDeValidacion, responderValidacion } = require('../utils/errores');
const fs = require('fs');
const { Op } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const {
  sequelize,
  Document,
  DocumentType,
  DocumentAttachment,
  Gestion
} = require('../models');
const {
  getCarreraId,
  getGestionByAnio,
  getDocumentTypeId,
  getFechaHoyBolivia,
  formatExpedido
} = require('../utils/compatibilityHelpers');
const { logActividad } = require('../utils/auditLogger');

const VALID_CATEGORIAS = ['carta', 'solicitud', 'informe', 'memorandum', 'otro'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeCategoria(cat) {
  if (!cat) return 'otro';
  const c = String(cat).toLowerCase().trim();
  return VALID_CATEGORIAS.includes(c) ? c : 'otro';
}

function buildExpedidoIncludes(gestionInclude = { model: Gestion, as: 'gestion' }) {
  return [
    gestionInclude,
    { model: DocumentAttachment, as: 'adjuntos' },
    {
      model: Document,
      as: 'documento_responde',
      attributes: ['id_documento', 'correlativo', 'nro_documento', 'remitente', 'asunto', 'fecha', 'estado'],
      include: [{ model: Gestion, as: 'gestion', attributes: ['anio'] }]
    }
  ];
}

async function resolveDocumentoRespuestaId(rawId, id_carrera, transaction) {
  if (rawId === undefined) return undefined;
  const trimmed = String(rawId || '').trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
  if (!UUID_RE.test(trimmed)) {
    const err = new Error('El identificador del documento recibido de respuesta no es válido.');
    err.statusCode = 400;
    throw err;
  }
  const target = await Document.findOne({
    where: { id_documento: trimmed, id_carrera },
    transaction
  });
  if (!target) {
    const err = new Error('El documento recibido seleccionado no existe o pertenece a otra carrera.');
    err.statusCode = 404;
    throw err;
  }
  return target.id_documento;
}

const getAll = async (req, res) => {
  try {
    const id_carrera = await getCarreraId(req);
    const id_tipo_documento = await getDocumentTypeId('Oficio expedido');
    const { gestion, estado, busqueda, categoria } = req.query || {};

    const where = {
      id_carrera,
      id_tipo_documento
    };

    if (estado && estado !== 'all') where.estado = estado;
    if (categoria && categoria !== 'all' && categoria !== 'todas') {
      where.categoria = sanitizeCategoria(categoria);
    }
    if (busqueda) {
      where[Op.or] = [
        { destinatario: { [Op.iLike]: `%${busqueda}%` } },
        { asunto: { [Op.iLike]: `%${busqueda}%` } },
        { descripcion: { [Op.iLike]: `%${busqueda}%` } },
        { nro_documento: { [Op.iLike]: `%${busqueda}%` } }
      ];
    }

    const gestionInclude = {
      model: Gestion,
      as: 'gestion'
    };
    if (gestion) {
      gestionInclude.where = { anio: parseInt(gestion, 10) };
    }

    const docs = await Document.findAll({
      where,
      include: buildExpedidoIncludes(gestionInclude),
      order: [
        [{ model: Gestion, as: 'gestion' }, 'anio', 'DESC'],
        ['correlativo', 'DESC']
      ]
    });

    return res.json(docs.map(formatExpedido));
  } catch (err) {
    console.error('Error getAll expedidos:', err);
    return res.status(500).json({ mensaje: 'Error al obtener expedidos' });
  }
};

const getNextNumber = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const id_carrera = await getCarreraId(req);
    const id_tipo_documento = await getDocumentTypeId('Oficio expedido', t);
    const anio = parseInt(req.query?.gestion, 10) || new Date().getFullYear();
    const gestion = await getGestionByAnio(anio, t);

    const last = await Document.findOne({
      where: {
        id_carrera,
        id_tipo_documento,
        id_gestion: gestion.id_gestion,
        correlativo: { [Op.ne]: null }
      },
      order: [['correlativo', 'DESC']],
      lock: t.LOCK.SHARE,
      transaction: t
    });

    await t.commit();
    const next = last && last.correlativo ? last.correlativo + 1 : 1;
    return res.json({ next, gestion: anio });
  } catch (err) {
    await t.rollback();
    console.error('Error getNextNumber expedidos:', err);
    return res.status(500).json({ mensaje: 'Error al obtener siguiente número' });
  }
};

const create = async (req, res) => {
  const id_carrera = await getCarreraId(req);
  const id_tipo_documento = await getDocumentTypeId('Oficio expedido');
  const {
    destinatario,
    asunto,
    descripcion,
    estado,
    requiere_respuesta,
    fecha,
    categoria,
    id_documento_respuesta,
    contenido_html,
    marcar_recibido_completado
  } = req.body;
  const anio = req.body.gestion ? parseInt(req.body.gestion, 10) : (fecha ? new Date(fecha).getFullYear() : new Date().getFullYear());
  const catSanitized = sanitizeCategoria(categoria);

  if (!String(destinatario || '').trim() || !String(asunto || '').trim()) {
    return res.status(400).json({ mensaje: 'El destinatario y el asunto son obligatorios.' });
  }

  let attempts = 0;
  let expedidoDoc = null;

  while (attempts < 3) {
    attempts++;
    const t = await sequelize.transaction();
    try {
      const gestion = await getGestionByAnio(anio, t);
      const resolvedRespuestaId = await resolveDocumentoRespuestaId(id_documento_respuesta, id_carrera, t);

      // Calcular correlativo dentro de la transacción
      const last = await Document.findOne({
        where: {
          id_carrera,
          id_tipo_documento,
          id_gestion: gestion.id_gestion,
          correlativo: { [Op.ne]: null }
        },
        order: [['correlativo', 'DESC']],
        lock: t.LOCK.UPDATE,
        transaction: t
      });

      const correlativo = last && last.correlativo ? last.correlativo + 1 : 1;
      const nro_documento = String(correlativo);
      const finalEstado = estado || 'pendiente';

      expedidoDoc = await Document.create({
        id_documento: uuidv4(),
        id_tipo_documento,
        id_gestion: gestion.id_gestion,
        id_carrera,
        nro_documento,
        correlativo,
        fecha: fecha || getFechaHoyBolivia(),
        remitente: 'Dirección de Carrera FINI',
        destinatario: destinatario || '',
        asunto: asunto || '',
        descripcion: descripcion || null,
        categoria: catSanitized,
        estado: finalEstado,
        requiere_respuesta: requiere_respuesta === 'true' || requiere_respuesta === true,
        id_documento_respuesta: resolvedRespuestaId || null,
        contenido_html: contenido_html || null,
        created_by: req.user?.id || null
      }, { transaction: t });

      if (resolvedRespuestaId && finalEstado === 'completado' && (marcar_recibido_completado === 'true' || marcar_recibido_completado === true)) {
        await Document.update(
          { estado: 'completado' },
          { where: { id_documento: resolvedRespuestaId, id_carrera }, transaction: t }
        );
      }

      if (req.file) {
        let finalFilePath = req.file.path;
        try {
          const uploadsExpedidosDir = path.resolve(__dirname, '../../uploads/expedidos');
          const targetDir = path.join(uploadsExpedidosDir, catSanitized);
          if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
          }
          const destinationPath = path.join(targetDir, path.basename(req.file.path));
          if (fs.existsSync(req.file.path)) {
            fs.renameSync(req.file.path, destinationPath);
            finalFilePath = destinationPath;
          }
        } catch (moveErr) {
          console.error('Aviso: no se pudo mover el archivo a la subcarpeta de categoría:', moveErr.message);
        }

        await DocumentAttachment.create({
          id_adjunto: uuidv4(),
          id_documento: expedidoDoc.id_documento,
          nombre_archivo: req.file.originalname,
          archivo_path: finalFilePath,
          archivo_tipo: req.file.mimetype || 'application/pdf',
          archivo_tamano: req.file.size || null
        }, { transaction: t });
      }

      await t.commit();
      break;
    } catch (err) {
      await t.rollback();
      if (err.statusCode) return res.status(err.statusCode).json({ mensaje: err.message });
      if (esErrorDeValidacion(err)) return responderValidacion(res, err);
      if (attempts >= 3) {
        console.error('Error create expedido tras reintentos:', err);
        return res.status(500).json({ mensaje: 'Error al crear expedido', error: err.message });
      }
    }
  }

  // Recargar con asociaciones para el formato final
  const createdDoc = await Document.findByPk(expedidoDoc.id_documento, {
    include: buildExpedidoIncludes()
  });

  logActividad(req, {
    modulo: 'EXPEDIDOS',
    accion: 'REGISTRO',
    descripcion: `Registró oficio expedido #${createdDoc.nro_correlativo || ''} para "${createdDoc.destinatario || ''}" - Asunto: "${createdDoc.asunto || ''}"`,
    detalles: { id_documento: createdDoc.id_documento, nro_correlativo: createdDoc.nro_correlativo }
  });

  return res.status(201).json(formatExpedido(createdDoc));
};

const update = async (req, res) => {
  try {
    const id_carrera = await getCarreraId(req);
    const doc = await Document.findOne({
      where: {
        id_documento: req.params.id,
        id_carrera
      },
      include: [
        { model: Gestion, as: 'gestion' },
        { model: DocumentAttachment, as: 'adjuntos' }
      ]
    });

    if (!doc) return res.status(404).json({ mensaje: 'Expedido no encontrado' });

    const fieldsToUpdate = {};
    if (req.body.destinatario !== undefined) fieldsToUpdate.destinatario = req.body.destinatario;
    if (req.body.asunto !== undefined) fieldsToUpdate.asunto = req.body.asunto;
    if (req.body.descripcion !== undefined) fieldsToUpdate.descripcion = req.body.descripcion;
    if (req.body.estado !== undefined) fieldsToUpdate.estado = req.body.estado;
    if (req.body.requiere_respuesta !== undefined) {
      fieldsToUpdate.requiere_respuesta = req.body.requiere_respuesta === 'true' || req.body.requiere_respuesta === true;
    }
    if (req.body.fecha !== undefined) fieldsToUpdate.fecha = req.body.fecha;
    if (req.body.contenido_html !== undefined) fieldsToUpdate.contenido_html = req.body.contenido_html;
    if (req.body.id_documento_respuesta !== undefined) {
      fieldsToUpdate.id_documento_respuesta = await resolveDocumentoRespuestaId(req.body.id_documento_respuesta, id_carrera);
    }
    if (req.body.gestion) {
      const g = await getGestionByAnio(req.body.gestion);
      fieldsToUpdate.id_gestion = g.id_gestion;
    }

    if (req.body.categoria !== undefined) {
      const newCat = sanitizeCategoria(req.body.categoria);
      fieldsToUpdate.categoria = newCat;

      // Si cambió de categoría, mover archivos adjuntos
      if (doc.adjuntos && doc.adjuntos.length > 0) {
        for (const adj of doc.adjuntos) {
          if (adj.archivo_path && fs.existsSync(adj.archivo_path)) {
            try {
              const uploadsExpedidosDir = path.resolve(__dirname, '../../uploads/expedidos');
              const targetDir = path.join(uploadsExpedidosDir, newCat);
              if (!fs.existsSync(targetDir)) {
                fs.mkdirSync(targetDir, { recursive: true });
              }
              const destinationPath = path.join(targetDir, path.basename(adj.archivo_path));
              if (adj.archivo_path !== destinationPath) {
                fs.renameSync(adj.archivo_path, destinationPath);
                await adj.update({ archivo_path: destinationPath });
              }
            } catch (moveErr) {
              console.error('Aviso: error al mover archivo de expedido por cambio de categoría:', moveErr.message);
            }
          }
        }
      }
    }

    await doc.update(fieldsToUpdate);

    const finalRespuestaId = fieldsToUpdate.id_documento_respuesta !== undefined
      ? fieldsToUpdate.id_documento_respuesta
      : doc.id_documento_respuesta;
    const finalEstado = fieldsToUpdate.estado !== undefined ? fieldsToUpdate.estado : doc.estado;
    if (
      finalRespuestaId &&
      finalEstado === 'completado' &&
      (req.body.marcar_recibido_completado === 'true' || req.body.marcar_recibido_completado === true)
    ) {
      await Document.update(
        { estado: 'completado' },
        { where: { id_documento: finalRespuestaId, id_carrera } }
      );
    }

    const reloaded = await Document.findByPk(doc.id_documento, {
      include: buildExpedidoIncludes()
    });

    logActividad(req, {
      modulo: 'EXPEDIDOS',
      accion: 'MODIFICACION',
      descripcion: `Modificó oficio expedido #${reloaded.nro_correlativo || ''} para "${reloaded.destinatario || ''}"`,
      detalles: { id_documento: reloaded.id_documento, campos_actualizados: Object.keys(fieldsToUpdate) }
    });

    return res.json(formatExpedido(reloaded));
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ mensaje: err.message });
    // Dato fuera de los valores permitidos (estado, categoría...): error del cliente, no del servidor
    if (esErrorDeValidacion(err)) return responderValidacion(res, err);
    console.error('Error update expedido:', err);
    return res.status(500).json({ mensaje: 'Error al actualizar expedido', error: err.message });
  }
};

const download = async (req, res) => {
  try {
    const id_carrera = await getCarreraId(req);
    const doc = await Document.findOne({
      where: { id_documento: req.params.id, id_carrera },
      include: [{ model: DocumentAttachment, as: 'adjuntos' }]
    });

    if (!doc || !doc.adjuntos || doc.adjuntos.length === 0) {
      return res.status(404).json({ mensaje: 'Archivo no encontrado' });
    }

    const attachment = doc.adjuntos[0];
    let absPath = path.resolve(attachment.archivo_path);
    if (!fs.existsSync(absPath)) {
      // Fallback a carpeta base de expedidos
      const fallbackBase = path.resolve(__dirname, '../../uploads/expedidos', path.basename(attachment.archivo_path));
      if (fs.existsSync(fallbackBase)) {
        absPath = fallbackBase;
      } else {
        return res.status(404).json({ mensaje: 'Archivo no existe en disco' });
      }
    }
    logActividad(req, {
      modulo: 'EXPEDIDOS',
      accion: 'DESCARGA',
      descripcion: `Descargó archivo de oficio expedido #${doc.nro_correlativo || ''} (${attachment.nombre_archivo || 'documento.pdf'})`,
      detalles: { id_documento: doc.id_documento, archivo: attachment.nombre_archivo }
    });

    return res.download(absPath, attachment.nombre_archivo || 'documento.pdf', (err) => {
      if (err && !res.headersSent) {
        console.error('Error enviando archivo en expedidos download:', err);
        return res.status(500).json({ mensaje: 'Error al enviar archivo' });
      }
    });
  } catch (err) {
    console.error('Error expedidos download:', err);
    return res.status(500).json({ mensaje: 'Error al descargar archivo' });
  }
};

const remove = async (req, res) => {
  try {
    const id_carrera = await getCarreraId(req);
    const doc = await Document.findOne({
      where: { id_documento: req.params.id, id_carrera },
      include: [{ model: DocumentAttachment, as: 'adjuntos' }]
    });

    if (!doc) return res.status(404).json({ mensaje: 'No encontrado' });

    const correlativo = doc.nro_correlativo;
    const destinatario = doc.destinatario;
    const asunto = doc.asunto;

    if (doc.adjuntos && doc.adjuntos.length > 0) {
      for (const adj of doc.adjuntos) {
        if (adj.archivo_path && fs.existsSync(adj.archivo_path)) {
          fs.unlinkSync(adj.archivo_path);
        }
        await adj.destroy();
      }
    }

    await doc.destroy();

    logActividad(req, {
      modulo: 'EXPEDIDOS',
      accion: 'ELIMINACION',
      descripcion: `Eliminó oficio expedido #${correlativo || ''} para "${destinatario || ''}" - Asunto: "${asunto || ''}"`,
      detalles: { id_documento: req.params.id, correlativo, destinatario, asunto }
    });

    return res.json({ mensaje: 'Eliminado exitosamente' });
  } catch (err) {
    return res.status(500).json({ mensaje: 'Error al eliminar' });
  }
};

module.exports = { getAll, getNextNumber, create, update, download, remove };

// Plantilla común para los documentos imprimibles de la Dirección de Carrera,
// con el formato de los oficios institucionales (membrete, CITE, A/DE, firmas y pie).
import {
  AlignmentType,
  BorderStyle,
  Document as DocxDocument,
  Footer,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType
} from 'docx';
import { getUserCarrera, getCarreraCorta } from './carreraHelper';

// Datos institucionales: cambiar aquí si cambian las autoridades o el contacto.
export const INSTITUCION = {
  universidad: 'Universidad Autónoma "Gabriel René Moreno"',
  facultad: 'Facultad Integral de Ichilo',
  carrera: 'Ingeniería en Sistemas',
  cite: 'DIR.CARR: ING.SISTEMAS F.IN.I.',
  ciudad: 'Yapacaní',
  lema: 'Innovación & Emprendimiento',
  direccion: 'Yapacaní - Av. Santa Cruz B. 12 de octubre',
  telefono: '(3) 933 6271',
  correo: 'sistemas.fini@uagrm.edu.bo',
  facebook: 'Ingeniería en Sistemas'
};

export const FIRMAS = {
  directora: {
    nombre: 'M.Sc. Ing. Alicia Serrano Rodríguez',
    cargo: 'DIRECTORA',
    detalle: ['CARRERA ING. EN SISTEMAS', 'Facultad Integral de Ichilo - U.A.G.R.M.']
  },
  vicedecano: {
    nombre: 'M.Sc. Ing. Luis Fernando Villaroel Santacruz',
    cargo: 'DECANO',
    detalle: ['FACULTAD INTEGRAL DE ICHILO', 'Universidad Autónoma Gabriel René Moreno']
  }
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

// "Yapacaní, 9 de noviembre de 2026"
export const lugarYFecha = (fecha = new Date()) =>
  `${INSTITUCION.ciudad}, ${fecha.getDate()} de ${MESES[fecha.getMonth()]} de ${fecha.getFullYear()}`;

// Convierte 'AAAA-MM-DD' a 'DD/MM/AAAA' sin pasar por Date (evita el desfase de zona horaria)
export const formatearFechaIso = (fecha) => {
  if (!fecha) return '';
  const [anio, mes, dia] = String(fecha).slice(0, 10).split('-');
  return `${dia}/${mes}/${anio}`;
};

// Texto corto para citar un documento de respaldo: "Of. Exp. 015/2026" / "Of. Rec. 20"
export const citarRespaldo = (doc) => {
  if (!doc) return '';
  const tipo = doc.tipo === 'recibido' ? 'Of. Rec.' : doc.tipo === 'expedido' ? 'Of. Exp.' : 'Doc.';
  return `${tipo} N° ${doc.nro_documento}`;
};

// Escapa texto para insertarlo en el HTML del documento
export const esc = (valor) =>
  String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const firmaHtml = (f) => `
  <div class="firma">
    <div class="linea"></div>
    <div class="firma-nombre">${esc(f.nombre)}</div>
    <div class="firma-cargo">${esc(f.cargo)}</div>
    ${f.detalle.map((d) => `<div class="firma-detalle">${esc(d)}</div>`).join('')}
  </div>`;

const ICONOS = {
  ubicacion: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>',
  telefono: '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>',
  correo: '<svg viewBox="0 0 24 24"><path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24"><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z"/></svg>'
};

/**
 * Abre una ventana con el documento en formato oficial y lanza la impresión.
 *
 * @param {object} doc
 * @param {string} doc.tituloVentana  Título de la pestaña del navegador
 * @param {string} doc.cite           Código del documento, ej. "OF. No. ____/2026"
 * @param {object} [doc.destinatario] { nombre, cargo } para el bloque "A:"
 * @param {boolean} [doc.conRemitente] Muestra el bloque "DE:" con la directora
 * @param {string} [doc.referencia]   Texto del bloque "REF:"
 * @param {string} [doc.titulo]       Título centrado (ej. "CONSTANCIA")
 * @param {string} doc.cuerpo         HTML del cuerpo (los datos ya deben venir escapados)
 * @param {Array}  doc.firmas         Lista de firmas (objetos de FIRMAS)
 */
// Abre la ventana de impresión. Debe llamarse directamente en el clic (antes de cualquier await),
// o el navegador la bloquea como ventana emergente.
export function abrirVentanaImpresion() {
  const ventana = window.open('', '_blank');
  if (!ventana) {
    alert('El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes para este sitio.');
    return null;
  }
  ventana.document.write('<p style="font-family:Arial,sans-serif;padding:24px;color:#555">Preparando documento...</p>');
  return ventana;
}

// Tabla con las fases de la convocatoria (fecha y documento de respaldo) para los imprimibles
export const tablaProcesoHtml = (avance) => {
  if (!avance?.fases?.length) return '';
  const filas = avance.fases.map((f) => `
    <tr>
      <td>${f.orden}. ${esc(f.nombre)}</td>
      <td style="white-space:nowrap">${f.cumplida ? esc(formatearFechaIso(f.fecha)) : 'Pendiente'}</td>
      <td>${f.cumplida && f.documento ? esc(citarRespaldo(f.documento)) : f.cumplida ? 'Sin respaldo registrado' : '—'}</td>
    </tr>`).join('');
  return `
    <table class="datos proceso">
      <tr><td class="titulo-tabla" colspan="3">Proceso de la convocatoria ${esc(avance.nro_convocatoria)}</td></tr>
      <tr><td class="campo">Fase</td><td class="campo">Fecha</td><td class="campo">Respaldo</td></tr>
      ${filas}
    </table>`;
};

export function buildDocumentoOficialHtml(doc, options = {}) {
  const {
    autoPrint = false,
    forWord = false,
    base = window.location.origin,
    escudoSrc,
    logoCarreraSrc
  } = options;

  const resolvedEscudo = escudoSrc || `${base}/escudo%20UAGRM.png`;
  const resolvedLogoCarrera = logoCarreraSrc || `${base}/logo-sistemas.svg`;

  const bloqueA = doc.destinatario ? `
    <div class="bloque">
      <div><span class="etiqueta">A: </span>${doc.htmlCampos ? doc.destinatario.nombre : esc(doc.destinatario.nombre)}</div>
      ${doc.destinatario.cargo ? `<div class="cargo">${doc.htmlCampos ? doc.destinatario.cargo : esc(doc.destinatario.cargo)}</div>` : ''}
    </div>` : '';

  const carreraActual = getUserCarrera();
  const carreraCorta = getCarreraCorta(carreraActual);

  const bloqueDe = doc.conRemitente ? `
    <div class="bloque">
      <div><span class="etiqueta">DE: </span>${doc.remitenteNombre ? (doc.htmlCampos ? doc.remitenteNombre : esc(doc.remitenteNombre)) : esc(FIRMAS.directora.nombre.replace('Ing. ', ''))}</div>
      <div class="cargo">${doc.remitenteCargo ? (doc.htmlCampos ? doc.remitenteCargo : esc(doc.remitenteCargo)) : `DIRECTORA DE CARRERA "${esc(carreraCorta)}" F.IN.I. – U.A.G.R.M.`}</div>
    </div>` : '';

  const bloqueRef = doc.referencia ? `
    <div class="bloque ref"><span class="etiqueta">REF.: </span><strong>${doc.htmlCampos ? doc.referencia : esc(doc.referencia)}</strong></div>` : '';

  const fechaTexto = doc.lugarFechaTexto || lugarYFecha();
  const citeTexto = doc.citeCompleto || `DIR.CARR: ${carreraCorta} F.IN.I. ${doc.cite || ''}`;
  const firmasList = Array.isArray(doc.firmas) && doc.firmas.length > 0 ? doc.firmas : [FIRMAS.directora];

  const htmlOpen = forWord
    ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="es">`
    : `<html lang="es">`;

  const headerHtml = forWord
    ? `
      <table style="width:100%; border-collapse:collapse; margin-bottom:6px;">
        <tr>
          <td style="width:78px; text-align:left; vertical-align:middle;">
            <img src="${resolvedEscudo}" width="66" height="66" alt="Escudo UAGRM" />
          </td>
          <td style="text-align:center; vertical-align:middle; font-family:'Monotype Corsiva', Georgia, serif; line-height:1.15;">
            <div style="font-size:18pt; color:#5b5f6b;">${esc(INSTITUCION.universidad)}</div>
            <div style="font-size:16pt; color:#c1121f;">${esc(INSTITUCION.facultad)}</div>
            <div style="font-size:16pt; color:#5b5f6b;">${esc(carreraActual)}</div>
          </td>
          <td style="width:78px; text-align:right; vertical-align:middle;">
            <img src="${resolvedLogoCarrera}" width="70" height="70" alt="Logo ${esc(carreraActual)}" />
          </td>
        </tr>
      </table>`
    : `
      <header class="membrete">
        <img class="escudo" src="${resolvedEscudo}" alt="Escudo UAGRM" />
        <div class="textos">
          <div class="u">${esc(INSTITUCION.universidad)}</div>
          <div class="f">${esc(INSTITUCION.facultad)}</div>
          <div class="c">${esc(carreraActual)}</div>
        </div>
        <img class="logo-carrera" src="${resolvedLogoCarrera}" alt="Logo ${esc(carreraActual)}" />
      </header>`;

  const firmasHtml = forWord
    ? `<table style="width:100%; border-collapse:collapse; margin-top:48px; text-align:center;">
        <tr>
          ${firmasList.map((f) => `
            <td style="width:${Math.floor(100 / firmasList.length)}%; padding:0 16px; vertical-align:top;">
              <div style="border-top:1px solid #111; width:220px; margin:0 auto 4px;"></div>
              <div style="font-style:italic; font-size:11pt;">${esc(f.nombre)}</div>
              <div style="font-family:Arial,sans-serif; font-weight:bold; letter-spacing:3px; font-size:10.5pt;">${esc(f.cargo)}</div>
              ${f.detalle.map((d) => `<div style="font-family:Arial,sans-serif; font-size:8.5pt;">${esc(d)}</div>`).join('')}
            </td>`).join('')}
        </tr>
      </table>`
    : `<div class="firmas">${firmasList.map(firmaHtml).join('')}</div>`;

  return `<!DOCTYPE html>
${htmlOpen}
<head>
  <meta charset="utf-8" />
  <title>${esc(doc.tituloVentana || 'Documento Oficial')}</title>
  ${forWord ? '' : '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Pinyon+Script&display=swap" />'}
  <style>
    @page { size: letter; margin: 12mm 20mm 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Times New Roman", Times, serif; color: #111; font-size: 12pt; line-height: 1.45; }
    table.pagina { width: 100%; border-collapse: collapse; }
    table.pagina > tbody > tr > td, table.pagina > tfoot > tr > td { padding: 0; }
    .espacio-pie { height: 16mm; }
    .membrete { display: grid; grid-template-columns: 70px 1fr 70px; align-items: center; gap: 10px; }
    .membrete img.escudo { width: 66px; height: auto; }
    .membrete img.logo-carrera { width: 72px; height: 72px; justify-self: end; }
    .membrete .textos { text-align: center; font-family: "Monotype Corsiva", "Pinyon Script", "Edwardian Script ITC", cursive; line-height: 1.12; }
    .membrete .u { font-size: 18pt; color: #5b5f6b; white-space: nowrap; }
    .membrete .f { font-size: 17pt; color: #c1121f; }
    .membrete .c { font-size: 17pt; color: #5b5f6b; }
    .lugar { text-align: right; margin-top: 10px; }
    .cite { text-align: right; font-weight: bold; }
    .bloque { margin-top: 12px; }
    .bloque .etiqueta { display: inline-block; width: 54px; padding-right: 8px; font-weight: bold; }
    .bloque .cargo { font-weight: bold; text-transform: uppercase; }
    .bloque.ref { margin-top: 12px; }
    .titulo { text-align: center; font-weight: bold; font-size: 15pt; letter-spacing: 3px; text-decoration: underline; margin: 22px 0 12px; }
    .cuerpo { margin-top: 16px; text-align: justify; }
    .cuerpo p { margin: 0 0 9px; text-indent: 48px; }
    .cuerpo p.sin-sangria { text-indent: 0; }
    .cuerpo .destacado { text-align: center; text-indent: 0; font-weight: bold; font-size: 13pt; margin: 10px 0; }
    .cuerpo ul, .cuerpo ol { margin: 6px 0 10px 32px; }
    table.datos { width: 88%; margin: 8px auto 12px; border-collapse: collapse; font-size: 11pt; line-height: 1.3; }
    table.datos td { border: 1px solid #555; padding: 3px 10px; }
    table.datos td.campo { width: 42%; font-weight: bold; background: #f2f2f2; }
    table.datos.doble td.campo { width: 17%; }
    table.datos.proceso { font-size: 10pt; }
    table.datos.proceso td { padding: 2px 10px; }
    table.datos.proceso td.campo { width: auto; }
    table.datos.proceso td.titulo-tabla { font-weight: bold; text-align: center; background: #e4e6ea; }
    .subtitulo { font-weight: bold; margin: 10px 0 2px; text-indent: 0 !important; }
    .cierre { break-inside: avoid; page-break-inside: avoid; }
    .atentamente { margin-top: 14px; }
    .firmas { display: flex; justify-content: space-around; gap: 30px; margin-top: 48px; text-align: center; }
    .firma { width: 46%; max-width: 260px; }
    .firma .linea { border-top: 1px solid #111; margin-bottom: 4px; }
    .firma-nombre { font-style: italic; font-size: 11pt; }
    .firma-cargo { font-family: Arial, sans-serif; font-weight: bold; letter-spacing: 3px; font-size: 10.5pt; }
    .firma-detalle { font-family: Arial, sans-serif; font-size: 8.5pt; }
    .cc { margin-top: 16px; font-family: Arial, sans-serif; font-style: italic; font-weight: bold; font-size: 10pt; }
    .pie { position: fixed; left: 0; right: 0; bottom: 0; background: #fff; font-family: Arial, sans-serif; font-size: 8.5pt; color: #555; }
    .pie .lema { text-align: center; letter-spacing: 6px; color: #b9bcc4; font-style: italic; font-size: 9pt; }
    .pie .raya { border-top: 2px solid #5b4fa3; margin: 3px 0 5px; }
    .pie .datos { display: flex; justify-content: space-between; gap: 8px; }
    .pie .datos span { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
    .pie svg { width: 11px; height: 11px; fill: #555; }
    @media screen { body { max-width: 216mm; margin: 10mm auto; padding: 0 18mm; } .pie { position: static; margin-top: 30px; } .espacio-pie { display: none; } }
  </style>
</head>
<body>
  <table class="pagina"><tfoot><tr><td><div class="espacio-pie"></div></td></tr></tfoot><tbody><tr><td>
  ${headerHtml}

  <div class="lugar">${esc(fechaTexto)}</div>
  <div class="cite">${esc(citeTexto)}</div>

  ${bloqueA}
  ${bloqueDe}
  ${bloqueRef}
  ${doc.titulo ? `<div class="titulo">${esc(doc.titulo)}</div>` : ''}

  <div class="cuerpo">${doc.cuerpo}</div>

  <div class="cierre">
    <div class="atentamente">Atentamente.</div>
    ${firmasHtml}
    <div class="cc">CC. Archivo.</div>
  </div>
  </td></tr></tbody></table>

  ${forWord ? `
  <div style="margin-top:28px; font-family:Arial,sans-serif; font-size:8.5pt; color:#555;">
    <div style="text-align:center; letter-spacing:5px; color:#b9bcc4; font-style:italic; font-size:9pt;">${esc(INSTITUCION.lema)}</div>
    <div style="border-top:2px solid #5b4fa3; margin:4px 0 6px;"></div>
    <table style="width:100%; border-collapse:collapse; font-size:8.5pt; color:#555;">
      <tr>
        <td style="text-align:left;">${esc(INSTITUCION.direccion)}</td>
        <td style="text-align:center;">${esc(INSTITUCION.correo)}</td>
        <td style="text-align:right;">${esc(INSTITUCION.facebook)}</td>
      </tr>
    </table>
  </div>` : `
  <footer class="pie">
    <div class="lema">${esc(INSTITUCION.lema)}</div>
    <div class="raya"></div>
    <div class="datos">
      <span>${ICONOS.ubicacion}${esc(INSTITUCION.direccion)}</span>
      <span>${ICONOS.correo}${esc(INSTITUCION.correo)}</span>
      <span>${ICONOS.facebook}${esc(INSTITUCION.facebook)}</span>
    </div>
  </footer>`}

  ${autoPrint ? `<script>window.onload = function () { setTimeout(function () { window.print(); }, 300); };</script>` : ''}
</body>
</html>`;
}

export function imprimirDocumentoOficial(doc, ventanaPrevia = null) {
  const ventana = ventanaPrevia || abrirVentanaImpresion();
  if (!ventana) return;
  ventana.document.open();
  ventana.document.write(buildDocumentoOficialHtml(doc, { autoPrint: true }));
  ventana.document.close();
}

async function imageUrlToPngBytes(url, width = 144, height = 144) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.includes('svg')) {
      const buf = await blob.arrayBuffer();
      return new Uint8Array(buf);
    }
    const svgText = await blob.text();
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
    const dataUrl = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(null);
      img.src = svgDataUrl;
    });
    if (!dataUrl) return null;
    const pngRes = await fetch(dataUrl);
    return new Uint8Array(await pngRes.arrayBuffer());
  } catch {
    return null;
  }
}

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
};

const NO_CELL_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
};

function mapDomAlignment(el) {
  const alignAttr = (el?.getAttribute?.('align') || '').toLowerCase();
  const styleAlign = (el?.style?.textAlign || '').toLowerCase();
  const val = styleAlign || alignAttr;
  if (val === 'center') return AlignmentType.CENTER;
  if (val === 'right') return AlignmentType.RIGHT;
  if (val === 'left') return AlignmentType.LEFT;
  return AlignmentType.JUSTIFIED;
}

function collectInlineRuns(node, fmt = {}) {
  const runs = [];
  if (!node) return runs;

  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent;
    if (text) {
      runs.push(
        new TextRun({
          text,
          font: 'Times New Roman',
          size: fmt.size || 24,
          bold: Boolean(fmt.bold),
          italics: Boolean(fmt.italics),
          underline: fmt.underline ? { type: UnderlineType.SINGLE } : undefined
        })
      );
    }
    return runs;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return runs;
  const tag = node.tagName.toUpperCase();
  if (tag === 'BR') {
    runs.push(new TextRun({ break: 1 }));
    return runs;
  }

  const nextFmt = {
    ...fmt,
    bold: fmt.bold || tag === 'B' || tag === 'STRONG',
    italics: fmt.italics || tag === 'I' || tag === 'EM',
    underline: fmt.underline || tag === 'U'
  };

  for (const child of Array.from(node.childNodes)) {
    runs.push(...collectInlineRuns(child, nextFmt));
  }
  return runs;
}

function htmlBodyToDocxParagraphs(htmlStr) {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${htmlStr || ''}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  const paragraphs = [];

  if (!root) return paragraphs;

  const pushParagraph = (node, opts = {}) => {
    const runs = collectInlineRuns(node, { bold: opts.bold, size: opts.size });
    if (runs.length === 0) return;
    paragraphs.push(
      new Paragraph({
        alignment: opts.alignment || mapDomAlignment(node),
        indent: opts.indent,
        spacing: opts.spacing || { line: 276, after: 120 },
        children: runs
      })
    );
  };

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent.trim();
      if (text) {
        paragraphs.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { line: 276, after: 120 },
            children: [new TextRun({ text, font: 'Times New Roman', size: 24 })]
          })
        );
      }
      continue;
    }

    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = child.tagName.toUpperCase();

    if (tag === 'UL' || tag === 'OL') {
      const items = Array.from(child.querySelectorAll(':scope > li'));
      items.forEach((li, idx) => {
        const prefix = tag === 'OL' ? `${idx + 1}. ` : '• ';
        const runs = [
          new TextRun({ text: prefix, font: 'Times New Roman', size: 24 }),
          ...collectInlineRuns(li)
        ];
        paragraphs.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            indent: { left: 540, hanging: 240 },
            spacing: { line: 276, after: 80 },
            children: runs
          })
        );
      });
      continue;
    }

    const isDestacado = child.classList?.contains('destacado');
    const isSinSangria = child.classList?.contains('sin-sangria');

    if (isDestacado) {
      pushParagraph(child, {
        alignment: AlignmentType.CENTER,
        bold: true,
        size: 26,
        spacing: { line: 276, before: 120, after: 140 }
      });
    } else if (tag === 'P' || tag === 'DIV') {
      pushParagraph(child, {
        indent: isSinSangria ? undefined : { firstLine: 560 }
      });
    } else {
      pushParagraph(child);
    }
  }

  return paragraphs;
}

export async function descargarDocumentoWord(doc, nombreArchivo = 'Oficio_Oficial.docx') {
  const base = window.location.origin;
  const carreraActual = getUserCarrera();
  const carreraCorta = getCarreraCorta(carreraActual);
  const fechaTexto = doc.lugarFechaTexto || lugarYFecha();
  const citeTexto = doc.citeCompleto || `DIR.CARR: ${carreraCorta} F.IN.I. ${doc.cite || ''}`;
  const firmasList = Array.isArray(doc.firmas) && doc.firmas.length > 0 ? doc.firmas : [FIRMAS.directora];

  const [escudoBytes, logoCarreraBytes] = await Promise.all([
    imageUrlToPngBytes(`${base}/escudo%20UAGRM.png`, 132, 132),
    imageUrlToPngBytes(`${base}/logo-sistemas.svg`, 144, 144)
  ]);

  const headerTable = new Table({
    width: { size: 9700, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 1300, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: escudoBytes
                  ? [new ImageRun({ data: escudoBytes, transformation: { width: 62, height: 62 }, type: 'png' })]
                  : []
              })
            ]
          }),
          new TableCell({
            width: { size: 7100, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: INSTITUCION.universidad,
                    font: 'Monotype Corsiva',
                    size: 32,
                    color: '5B5F6B'
                  })
                ]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: INSTITUCION.facultad,
                    font: 'Monotype Corsiva',
                    size: 29,
                    color: 'C1121F'
                  })
                ]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: carreraActual,
                    font: 'Monotype Corsiva',
                    size: 29,
                    color: '5B5F6B'
                  })
                ]
              })
            ]
          }),
          new TableCell({
            width: { size: 1300, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: logoCarreraBytes
                  ? [new ImageRun({ data: logoCarreraBytes, transformation: { width: 64, height: 64 }, type: 'png' })]
                  : []
              })
            ]
          })
        ]
      })
    ]
  });

  const children = [
    headerTable,
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 120, after: 20 },
      children: [new TextRun({ text: fechaTexto, font: 'Times New Roman', size: 24 })]
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 140 },
      children: [new TextRun({ text: citeTexto, font: 'Times New Roman', size: 24, bold: true })]
    })
  ];

  // Bloques A / DE / REF en tabla sin bordes para alineación perfecta
  const metaRows = [];
  if (doc.destinatario) {
    const destParas = [
      new Paragraph({
        spacing: { after: 20 },
        children: [new TextRun({ text: doc.destinatario.nombre || '', font: 'Times New Roman', size: 24 })]
      })
    ];
    if (doc.destinatario.cargo) {
      destParas.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [new TextRun({ text: String(doc.destinatario.cargo).toUpperCase(), font: 'Times New Roman', size: 24, bold: true })]
        })
      );
    }
    metaRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 850, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [new Paragraph({ children: [new TextRun({ text: 'A:', font: 'Times New Roman', size: 24, bold: true })] })]
          }),
          new TableCell({
            width: { size: 8850, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: destParas
          })
        ]
      })
    );
  }

  if (doc.conRemitente) {
    const remNombre = doc.remitenteNombre || FIRMAS.directora.nombre.replace('Ing. ', '');
    const remCargo = doc.remitenteCargo || `DIRECTORA DE CARRERA "${carreraCorta}" F.IN.I. – U.A.G.R.M.`;
    metaRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 850, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [new Paragraph({ children: [new TextRun({ text: 'DE:', font: 'Times New Roman', size: 24, bold: true })] })]
          }),
          new TableCell({
            width: { size: 8850, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                spacing: { after: 20 },
                children: [new TextRun({ text: remNombre, font: 'Times New Roman', size: 24 })]
              }),
              new Paragraph({
                spacing: { after: 100 },
                children: [new TextRun({ text: String(remCargo).toUpperCase(), font: 'Times New Roman', size: 24, bold: true })]
              })
            ]
          })
        ]
      })
    );
  }

  if (doc.referencia) {
    metaRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 850, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [new Paragraph({ children: [new TextRun({ text: 'REF.:', font: 'Times New Roman', size: 24, bold: true })] })]
          }),
          new TableCell({
            width: { size: 8850, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                spacing: { after: 120 },
                children: [new TextRun({ text: doc.referencia, font: 'Times New Roman', size: 24, bold: true })]
              })
            ]
          })
        ]
      })
    );
  }

  if (metaRows.length > 0) {
    children.push(
      new Table({
        width: { size: 9700, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: NO_BORDERS,
        rows: metaRows
      })
    );
  }

  if (doc.titulo) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 200, after: 160 },
        children: [
          new TextRun({
            text: doc.titulo,
            font: 'Times New Roman',
            size: 28,
            bold: true,
            underline: { type: UnderlineType.SINGLE }
          })
        ]
      })
    );
  } else {
    children.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
  }

  children.push(...htmlBodyToDocxParagraphs(doc.cuerpo));

  children.push(
    new Paragraph({
      spacing: { before: 140, after: 520 },
      children: [new TextRun({ text: 'Atentamente.', font: 'Times New Roman', size: 24 })]
    })
  );

  // Tabla compacta de firmas
  const sigCells = firmasList.map((f) => {
    const colWidth = Math.floor(9700 / firmasList.length);
    return new TableCell({
      width: { size: colWidth, type: WidthType.DXA },
      borders: NO_CELL_BORDERS,
      margins: { left: 260, right: 260 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          border: { top: { style: BorderStyle.SINGLE, size: 6, color: '111111' } },
          spacing: { before: 40, after: 20 },
          children: [new TextRun({ text: f.nombre, font: 'Times New Roman', size: 22, italics: true })]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 20 },
          children: [new TextRun({ text: f.cargo.split('').join(' '), font: 'Arial', size: 20, bold: true })]
        }),
        ...f.detalle.map(
          (d) =>
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 10 },
              children: [new TextRun({ text: d, font: 'Arial', size: 17 })]
            })
        )
      ]
    });
  });

  children.push(
    new Table({
      width: { size: 9700, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: [new TableRow({ children: sigCells })]
    })
  );

  children.push(
    new Paragraph({
      spacing: { before: 180, after: 0 },
      children: [new TextRun({ text: 'CC. Archivo.', font: 'Arial', size: 20, bold: true, italics: true })]
    })
  );

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: INSTITUCION.lema,
            font: 'Arial',
            size: 17,
            italics: true,
            color: '9CA3AF'
          })
        ]
      }),
      new Paragraph({
        border: { top: { style: BorderStyle.SINGLE, size: 12, color: '5B4FA3' } },
        spacing: { before: 20, after: 20 },
        children: []
      }),
      new Table({
        width: { size: 9700, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: NO_BORDERS,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 3600, type: WidthType.DXA },
                borders: NO_CELL_BORDERS,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    children: [new TextRun({ text: INSTITUCION.direccion, font: 'Arial', size: 17, color: '555555' })]
                  })
                ]
              }),
              new TableCell({
                width: { size: 3200, type: WidthType.DXA },
                borders: NO_CELL_BORDERS,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: INSTITUCION.correo, font: 'Arial', size: 17, color: '555555' })]
                  })
                ]
              }),
              new TableCell({
                width: { size: 2900, type: WidthType.DXA },
                borders: NO_CELL_BORDERS,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [new TextRun({ text: INSTITUCION.facebook, font: 'Arial', size: 17, color: '555555' })]
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });

  const docxDoc = new DocxDocument({
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 720, right: 1220, bottom: 1080, left: 1220, header: 400, footer: 420 }
          }
        },
        footers: { default: footer },
        children
      }
    ]
  });

  const blob = await Packer.toBlob(docxDoc);
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  const cleanName = nombreArchivo.replace(/\.docx?$/i, '');
  link.download = `${cleanName}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

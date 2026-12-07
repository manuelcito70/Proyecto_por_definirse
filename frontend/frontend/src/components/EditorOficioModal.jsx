import React, { useState, useEffect, useRef } from 'react';
import {
  INSTITUCION,
  FIRMAS,
  esc,
  lugarYFecha,
  imprimirDocumentoOficial,
  descargarDocumentoWord
} from '../utils/documentoOficial';
import { getUserCarrera, getCarreraCorta } from '../utils/carreraHelper';

const PREFIJO_POR_TIPO = {
  oficio: 'OF.',
  informe: 'INF.',
  memorandum: 'MEM.',
  carta: 'CARTA',
  constancia: 'CONST.'
};

const TITULO_POR_TIPO = {
  oficio: '',
  informe: 'INFORME',
  memorandum: 'MEMORÁNDUM',
  carta: '',
  constancia: 'CONSTANCIA'
};

function mapCategoriaToPlantilla(categoria) {
  if (categoria === 'informe') return 'informe';
  if (categoria === 'memorandum') return 'memorandum';
  if (categoria === 'carta') return 'carta';
  return 'oficio';
}

function formatFechaDocumento(fechaStr) {
  if (!fechaStr) return lugarYFecha(new Date());
  const parts = String(fechaStr).slice(0, 10).split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
    const [anio, mes, dia] = parts;
    return lugarYFecha(new Date(anio, mes - 1, dia));
  }
  return lugarYFecha(new Date());
}

function buildDefaultBodyHtml(doc, tipoPlantilla) {
  const carreraActual = getUserCarrera();
  const responde = doc?.documento_responde;
  const descripcion = String(doc?.descripcion || '').trim();
  const asunto = String(doc?.asunto || '').trim();

  if (tipoPlantilla === 'constancia') {
    return [
      `<p>La suscrita Directora de la Carrera de ${esc(carreraActual)} de la Facultad Integral de Ichilo, de la Universidad Autónoma "Gabriel René Moreno", a solicitud del interesado(a):</p>`,
      `<p class="destacado">HACE CONSTAR:</p>`,
      `<p class="sin-sangria">${descripcion ? esc(descripcion) : `Que respecto a ${esc(asunto || 'la solicitud presentada')}, se extiende la presente constancia conforme a los registros oficiales de esta Dirección de Carrera.`}</p>`,
      `<p>Se extiende la presente constancia para los fines que el(la) interesado(a) viere conveniente.</p>`
    ].join('');
  }

  const parrafos = ['<p class="sin-sangria">De mi mayor consideración:</p>'];

  if (responde) {
    const nroRec = String(responde.nro_recibido || 'S/N').padStart(2, '0');
    const gestRec = responde.gestion || doc?.gestion || '';
    const remRec = responde.remitente ? ` remitido por <strong>${esc(responde.remitente)}</strong>` : '';
    const refAsunto = responde.asunto ? ` con referencia "${esc(responde.asunto)}"` : '';
    parrafos.push(
      `<p>En atención y respuesta al documento recibido <strong>Of. Rec. N° ${esc(nroRec)}${gestRec ? `/${esc(gestRec)}` : ''}</strong>${remRec}${refAsunto}, me dirijo a su autoridad para remitir lo correspondiente respecto a <strong>${esc(asunto || 'el asunto de referencia')}</strong>.</p>`
    );
  } else {
    parrafos.push(
      `<p>Mediante la presente me dirijo a su distinguida autoridad para hacerle llegar la información y documentación correspondiente a <strong>${esc(asunto || 'el asunto de referencia')}</strong>.</p>`
    );
  }

  if (descripcion) {
    descripcion
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((linea) => {
        parrafos.push(`<p>${esc(linea)}</p>`);
      });
  }

  parrafos.push(
    '<p>Sin otro particular, me despido de usted con las consideraciones más distinguidas.</p>'
  );

  return parrafos.join('');
}

const EditorOficioModal = ({
  isOpen,
  doc,
  onClose,
  onSaveDraft,
  savingDraft = false
}) => {
  const carreraActual = getUserCarrera();
  const carreraCorta = getCarreraCorta(carreraActual);

  const [tipoPlantilla, setTipoPlantilla] = useState('oficio');
  const [conDecano, setConDecano] = useState(false);
  const [lugarFechaTexto, setLugarFechaTexto] = useState('');
  const [citeTexto, setCiteTexto] = useState('');
  const [destNombre, setDestNombre] = useState('');
  const [destCargo, setDestCargo] = useState('');
  const [deNombre, setDeNombre] = useState('');
  const [deCargo, setDeCargo] = useState('');
  const [referencia, setReferencia] = useState('');
  const [tituloDoc, setTituloDoc] = useState('');
  const [exportingWord, setExportingWord] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState('');

  const bodyRef = useRef(null);

  const nroStr = String(doc?.nro_oficio || '____').padStart(2, '0');
  const gestionStr = doc?.gestion || new Date().getFullYear();

  const inicializarDesdeDoc = (plantillaOverride = null, forceResetBody = false) => {
    if (!doc) return;
    const plantilla = plantillaOverride || mapCategoriaToPlantilla(doc.categoria);
    const prefijo = PREFIJO_POR_TIPO[plantilla] || 'OF.';

    setTipoPlantilla(plantilla);
    setConDecano(plantilla === 'constancia');
    setLugarFechaTexto(formatFechaDocumento(doc.fecha));
    setCiteTexto(`DIR.CARR: ${carreraCorta} F.IN.I. ${prefijo} No. ${nroStr}/${gestionStr}`);
    setDestNombre(doc.destinatario || '');
    setDestCargo('Facultad Integral de Ichilo – U.A.G.R.M.');
    setDeNombre(FIRMAS.directora.nombre.replace('Ing. ', ''));
    setDeCargo(`DIRECTORA DE CARRERA "${carreraCorta}" F.IN.I. – U.A.G.R.M.`);
    setReferencia(doc.asunto || '');
    setTituloDoc(TITULO_POR_TIPO[plantilla] || '');

    const htmlBody = !forceResetBody && doc.contenido_html
      ? doc.contenido_html
      : buildDefaultBodyHtml(doc, plantilla);

    requestAnimationFrame(() => {
      if (bodyRef.current) {
        bodyRef.current.innerHTML = htmlBody;
      }
    });
  };

  useEffect(() => {
    if (isOpen && doc) {
      setStatusFeedback('');
      inicializarDesdeDoc();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, doc?.id, doc?.nro_oficio]);

  if (!isOpen || !doc) return null;

  const handleTipoChange = (nuevoTipo) => {
    const prefijo = PREFIJO_POR_TIPO[nuevoTipo] || 'OF.';
    setTipoPlantilla(nuevoTipo);
    setCiteTexto(`DIR.CARR: ${carreraCorta} F.IN.I. ${prefijo} No. ${nroStr}/${gestionStr}`);
    setTituloDoc(TITULO_POR_TIPO[nuevoTipo] || '');
    if (nuevoTipo === 'constancia') {
      setConDecano(true);
    }
  };

  const execFormat = (command, value = null) => {
    if (bodyRef.current) {
      bodyRef.current.focus();
      document.execCommand(command, false, value);
    }
  };

  const buildPayloadDocumento = () => {
    const cuerpoHtml = bodyRef.current ? bodyRef.current.innerHTML : '';
    const firmas = conDecano ? [FIRMAS.directora, FIRMAS.vicedecano] : [FIRMAS.directora];
    const mostrarEncabezadosCarta = tipoPlantilla !== 'constancia';

    return {
      tituloVentana: `Oficio N° ${nroStr}/${gestionStr} - ${referencia || 'SIGAD'}`,
      lugarFechaTexto,
      citeCompleto: citeTexto,
      destinatario: mostrarEncabezadosCarta
        ? { nombre: destNombre, cargo: destCargo }
        : null,
      conRemitente: mostrarEncabezadosCarta,
      remitenteNombre: deNombre,
      remitenteCargo: deCargo,
      referencia: mostrarEncabezadosCarta ? referencia : '',
      titulo: tituloDoc.trim(),
      cuerpo: cuerpoHtml,
      firmas
    };
  };

  const handlePrint = () => {
    imprimirDocumentoOficial(buildPayloadDocumento());
  };

  const handleDownloadWord = async () => {
    try {
      setExportingWord(true);
      const filename = `Oficio_${nroStr}_${gestionStr}.docx`;
      await descargarDocumentoWord(buildPayloadDocumento(), filename);
      setStatusFeedback('Documento Word (.docx) descargado.');
    } catch (err) {
      alert('No se pudo generar el archivo Word: ' + err.message);
    } finally {
      setExportingWord(false);
    }
  };

  const handleSave = async () => {
    if (!onSaveDraft || !bodyRef.current) return;
    const html = bodyRef.current.innerHTML;
    const ok = await onSaveDraft(html);
    if (ok !== false) {
      setStatusFeedback('Borrador guardado en el expediente.');
    }
  };

  const toolbarBtn =
    'p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer flex items-center justify-center';

  return (
    <div
      className="fixed inset-0 z-[110] overflow-y-auto flex items-start justify-center p-2 sm:p-4 pt-12 sm:pt-14 pb-8 modal-glass-backdrop"
      onClick={() => !savingDraft && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-5xl modal-glass-card rounded-2xl overflow-hidden flex flex-col max-h-[calc(100vh-72px)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-glass-header px-5 py-3.5 flex items-center justify-between text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl modal-glass-badge flex items-center justify-center text-[#c5a059] shrink-0">
              <span className="material-symbols-outlined text-xl">edit_document</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-institutional-serif text-sm sm:text-base font-bold tracking-wide text-white">
                  Editor Oficial Tipo Word
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-label-code font-bold bg-[#c1121f] text-white border border-white/20">
                  Oficio N.° {nroStr}/{gestionStr}
                </span>
              </div>
              <p className="text-[11px] text-blue-100/80 truncate">
                Edita el texto directamente sobre la hoja institucional y exporta a Word (.docx) o PDF
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
            title="Cerrar editor"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Barra de herramientas estilo Word */}
        <div className="bg-slate-100 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('undo')} className={toolbarBtn} title="Deshacer">
              <span className="material-symbols-outlined text-base">undo</span>
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('redo')} className={toolbarBtn} title="Rehacer">
              <span className="material-symbols-outlined text-base">redo</span>
            </button>

            <span className="w-px h-5 bg-slate-300 mx-1"></span>

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('bold')} className={`${toolbarBtn} font-bold px-2`} title="Negrita">
              B
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('italic')} className={`${toolbarBtn} italic font-serif px-2.5`} title="Cursiva">
              I
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('underline')} className={`${toolbarBtn} underline px-2`} title="Subrayado">
              U
            </button>

            <span className="w-px h-5 bg-slate-300 mx-1"></span>

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('justifyLeft')} className={toolbarBtn} title="Alinear izquierda">
              <span className="material-symbols-outlined text-base">format_align_left</span>
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('justifyCenter')} className={toolbarBtn} title="Centrar">
              <span className="material-symbols-outlined text-base">format_align_center</span>
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('justifyRight')} className={toolbarBtn} title="Alinear derecha">
              <span className="material-symbols-outlined text-base">format_align_right</span>
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('justifyFull')} className={toolbarBtn} title="Justificar">
              <span className="material-symbols-outlined text-base">format_align_justify</span>
            </button>

            <span className="w-px h-5 bg-slate-300 mx-1"></span>

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('insertUnorderedList')} className={toolbarBtn} title="Lista con viñetas">
              <span className="material-symbols-outlined text-base">format_list_bulleted</span>
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFormat('insertOrderedList')} className={toolbarBtn} title="Lista numerada">
              <span className="material-symbols-outlined text-base">format_list_numbered</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={tipoPlantilla}
              onChange={(e) => handleTipoChange(e.target.value)}
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 outline-none cursor-pointer"
              title="Tipo de plantilla"
            >
              <option value="oficio">Plantilla: Oficio</option>
              <option value="informe">Plantilla: Informe</option>
              <option value="memorandum">Plantilla: Memorándum</option>
              <option value="carta">Plantilla: Carta</option>
              <option value="constancia">Plantilla: Constancia</option>
            </select>

            <label className="inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={conDecano}
                onChange={(e) => setConDecano(e.target.checked)}
                className="accent-[#0b2545]"
              />
              <span>Incluir firma Decano</span>
            </label>

            <button
              type="button"
              onClick={() => inicializarDesdeDoc(tipoPlantilla, true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
              title="Regenerar cuerpo desde los datos del oficio"
            >
              <span className="material-symbols-outlined text-sm">restart_alt</span>
              <span>Restablecer</span>
            </button>
          </div>
        </div>

        {/* Área de hoja de papel editable */}
        <div className="flex-1 overflow-y-auto bg-slate-200/90 word-paper-desk p-3 sm:p-6">
          <div
            className="mx-auto word-paper-sheet bg-white text-[#111] shadow-xl border border-slate-300 rounded-sm"
            style={{
              maxWidth: '216mm',
              minHeight: '279mm',
              padding: '14mm 18mm 14mm',
              fontFamily: '"Times New Roman", Times, serif',
              fontSize: '12pt',
              lineHeight: 1.45
            }}
          >
            {/* Membrete institucional */}
            <div className="grid grid-cols-[70px_1fr_70px] items-center gap-3 pb-2">
              <img src="/escudo%20UAGRM.png" alt="Escudo UAGRM" className="w-[66px] h-auto" />
              <div
                className="text-center leading-[1.15]"
                style={{ fontFamily: '"Monotype Corsiva", "Pinyon Script", Georgia, serif' }}
              >
                <div className="text-[19pt] text-[#5b5f6b]">{INSTITUCION.universidad}</div>
                <div className="text-[17pt] text-[#c1121f]">{INSTITUCION.facultad}</div>
                <div className="text-[17pt] text-[#5b5f6b]">{carreraActual}</div>
              </div>
              <img src="/logo-sistemas.svg" alt="Logo Carrera" className="w-[70px] h-[70px] justify-self-end" />
            </div>

            {/* Lugar / fecha y CITE editables */}
            <div className="text-right mt-2">
              <input
                type="text"
                value={lugarFechaTexto}
                onChange={(e) => setLugarFechaTexto(e.target.value)}
                className="text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none w-full sm:w-80 text-[#111]"
                style={{ fontFamily: '"Times New Roman", Times, serif', fontSize: '12pt' }}
              />
            </div>
            <div className="text-right font-bold mt-0.5">
              <input
                type="text"
                value={citeTexto}
                onChange={(e) => setCiteTexto(e.target.value)}
                className="text-right font-bold bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none w-full text-[#111]"
                style={{ fontFamily: '"Times New Roman", Times, serif', fontSize: '12pt' }}
              />
            </div>

            {/* Bloques A / DE / REF */}
            {tipoPlantilla !== 'constancia' && (
              <div className="mt-3 space-y-2.5">
                <div>
                  <div className="flex items-baseline">
                    <span className="inline-block w-[46px] font-bold shrink-0">A:</span>
                    <input
                      type="text"
                      value={destNombre}
                      onChange={(e) => setDestNombre(e.target.value)}
                      placeholder="Nombre o autoridad destinataria"
                      className="flex-1 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none text-[#111]"
                    />
                  </div>
                  <input
                    type="text"
                    value={destCargo}
                    onChange={(e) => setDestCargo(e.target.value)}
                    placeholder="Cargo o unidad"
                    className="w-full font-bold uppercase bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none text-[#111]"
                  />
                </div>

                <div>
                  <div className="flex items-baseline">
                    <span className="inline-block w-[46px] font-bold shrink-0">DE:</span>
                    <input
                      type="text"
                      value={deNombre}
                      onChange={(e) => setDeNombre(e.target.value)}
                      className="flex-1 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none text-[#111]"
                    />
                  </div>
                  <input
                    type="text"
                    value={deCargo}
                    onChange={(e) => setDeCargo(e.target.value)}
                    className="w-full font-bold uppercase bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none text-[#111]"
                  />
                </div>

                <div className="flex items-baseline">
                  <span className="inline-block w-[46px] font-bold shrink-0">REF.:</span>
                  <input
                    type="text"
                    value={referencia}
                    onChange={(e) => setReferencia(e.target.value)}
                    placeholder="Asunto de referencia"
                    className="flex-1 font-bold bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none text-[#111]"
                  />
                </div>
              </div>
            )}

            {/* Título centrado opcional */}
            {(tituloDoc || tipoPlantilla === 'constancia' || tipoPlantilla === 'informe' || tipoPlantilla === 'memorandum') && (
              <div className="mt-5 mb-3 text-center">
                <input
                  type="text"
                  value={tituloDoc}
                  onChange={(e) => setTituloDoc(e.target.value)}
                  placeholder="TÍTULO DEL DOCUMENTO"
                  className="text-center font-bold uppercase underline tracking-[3px] text-[15pt] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#0b2545] outline-none w-full text-[#111]"
                />
              </div>
            )}

            {/* Cuerpo editable tipo Word */}
            <div
              ref={bodyRef}
              contentEditable
              suppressContentEditableWarning
              className="mt-4 text-justify outline-none rounded p-1.5 border border-dashed border-slate-300/80 focus:border-[#0b2545] focus:bg-blue-50/15 min-h-[220px] [&_p]:mb-2.5 [&_p]:indent-12 [&_p.sin-sangria]:indent-0 [&_p.destacado]:text-center [&_p.destacado]:indent-0 [&_p.destacado]:font-bold [&_p.destacado]:text-[13pt] [&_ul]:list-disc [&_ul]:ml-8 [&_ol]:list-decimal [&_ol]:ml-8"
            />

            {/* Cierre y firmas */}
            <div className="mt-4">
              <div>Atentamente.</div>
              <div className="flex justify-around gap-8 mt-12 text-center">
                <div className="w-[46%] max-w-[260px]">
                  <div className="border-t border-[#111] mb-1"></div>
                  <div className="italic text-[11pt]">{FIRMAS.directora.nombre}</div>
                  <div className="font-sans font-bold tracking-[3px] text-[10.5pt]">{FIRMAS.directora.cargo}</div>
                  {FIRMAS.directora.detalle.map((d) => (
                    <div key={d} className="font-sans text-[8.5pt]">{d}</div>
                  ))}
                </div>
                {conDecano && (
                  <div className="w-[46%] max-w-[260px]">
                    <div className="border-t border-[#111] mb-1"></div>
                    <div className="italic text-[11pt]">{FIRMAS.vicedecano.nombre}</div>
                    <div className="font-sans font-bold tracking-[3px] text-[10.5pt]">{FIRMAS.vicedecano.cargo}</div>
                    {FIRMAS.vicedecano.detalle.map((d) => (
                      <div key={d} className="font-sans text-[8.5pt]">{d}</div>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-4 font-sans italic font-bold text-[10pt]">CC. Archivo.</div>
            </div>

            {/* Pie institucional */}
            <div className="mt-8 pt-2 font-sans text-[8.5pt] text-[#555]">
              <div className="text-center tracking-[6px] text-[#b9bcc4] italic text-[9pt]">{INSTITUCION.lema}</div>
              <div className="border-t-2 border-[#5b4fa3] my-1"></div>
              <div className="flex justify-between gap-2 flex-wrap">
                <span>{INSTITUCION.direccion}</span>
                <span>{INSTITUCION.correo}</span>
                <span>{INSTITUCION.facebook}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer de acciones */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-semibold text-emerald-700 min-h-[16px]">
            {statusFeedback || 'Haz clic sobre cualquier texto del documento para editarlo libremente.'}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Cerrar
            </button>

            {onSaveDraft && (
              <button
                type="button"
                onClick={handleSave}
                disabled={savingDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#0b2545]/30 bg-[#0b2545]/10 hover:bg-[#0b2545] hover:text-white text-[#0b2545] font-bold text-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-base">save</span>
                <span>{savingDraft ? 'Guardando...' : 'Guardar borrador'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={exportingWord}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-base">description</span>
              <span>{exportingWord ? 'Generando...' : 'Descargar Word (.docx)'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c1121f] hover:bg-[#93000a] text-white font-bold text-xs shadow-sm transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">print</span>
              <span>Imprimir / PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EditorOficioModal;

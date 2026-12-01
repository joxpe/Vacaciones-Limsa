// main.js
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

const supabase = createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

// ==== Elementos del DOM ====
const $wh      = document.getElementById('warehouse');
const $emp     = document.getElementById('employee');
const $search  = document.getElementById('search');
const $start   = document.getElementById('start');
const $end     = document.getElementById('end');
const $submit  = document.getElementById('submit');
const $msg     = document.getElementById('msg');
const $my      = document.getElementById('my-requests');
const $empInfo = document.getElementById('emp-info');
const $year    = document.getElementById('vacation-year');

const $loc      = document.getElementById('v-localizacion');
const $dep      = document.getElementById('v-departamento');
const $bod      = document.getElementById('v-bodega');
const $ingreso  = document.getElementById('v-ingreso');
const $cupo     = document.getElementById('v-cupo');
const $carryover= document.getElementById('v-carryover');
const $available= document.getElementById('v-available');
const $usado    = document.getElementById('v-usado');
const $restante = document.getElementById('v-restante');
const $eligible = document.getElementById('v-eligible');
const $antig    = document.getElementById('v-antig');

let EMPLOYEES = [];
let CURRENT_EMP = null;
let ACTIVE_YEARS = [];
let CURRENT_YEAR = null;

// ==== Utilidades ====
function showMsg(text, ok=false){
  $msg.textContent = text || '';
  $msg.className = 'msg ' + (ok ? 'ok' : 'err');
}
function fmt(d){
  if(!d) return '-';
  if (d instanceof Date && !isNaN(d)) {
    return d.toLocaleDateString('es-MX', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' });
  }
  const s = String(d);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const dt = new Date(Date.UTC(+m[1], +m[2]-1, +m[3]));
    return dt.toLocaleDateString('es-MX', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' });
  }
  const dt = new Date(s);
  if (!isNaN(dt)) {
    return dt.toLocaleDateString('es-MX', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' });
  }
  return s;
}
function fmtLong(d){
  if(!d) return '-';
  const s = String(d);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dt = m ? new Date(Date.UTC(+m[1], +m[2]-1, +m[3])) : new Date(s);
  if (isNaN(dt)) return s;
  return dt.toLocaleDateString('es-MX', {
    day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC'
  });
}
function fmtDateTime(d){
  if(!d) return '-';
  const dt = new Date(d);
  if (isNaN(dt)) return String(d);
  return dt.toLocaleString('es-MX', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}
function norm(s){
  return (s || "").toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
function escapeHtml(s){
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
function initials(nombre){
  const p = String(nombre || '').split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase();
}
function yearsMonthsLabel(fromISO, toDate = new Date()){
  if(!fromISO) return '0.00';
  const s = String(fromISO);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const start = m ? new Date(Date.UTC(+m[1], +m[2]-1, +m[3])) : new Date(s);
  if (isNaN(start)) return '0.00';

  let totalMonths = (toDate.getUTCFullYear() - start.getUTCFullYear()) * 12
                  + (toDate.getUTCMonth() - start.getUTCMonth());
  const dayStart = start.getUTCDate();
  const dayNow   = toDate.getUTCDate();
  if (dayNow < dayStart) totalMonths -= 1;
  if (totalMonths < 0) totalMonths = 0;

  const years  = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  return `${years}.${String(months).padStart(2, '0')}`;
}


function countDaysInclusive(startISO, endISO){
  if(!startISO || !endISO) return 0;
  const a = new Date(startISO + 'T00:00:00');
  const b = new Date(endISO + 'T00:00:00');
  if (isNaN(a) || isNaN(b) || b < a) return 0;
  const ms = b.getTime() - a.getTime();
  return Math.floor(ms / 86400000) + 1;
}

function syncYearUi(){
  CURRENT_YEAR = Number($year.value) || null;
  document.getElementById('request-fields').disabled = !CURRENT_YEAR;
  document.getElementById('request-history').hidden = !CURRENT_YEAR;
  document.querySelectorAll('.selected-year-label').forEach(el => {
    el.textContent = CURRENT_YEAR ?? '—';
  });
  const min = `${CURRENT_YEAR}-01-01`;
  const max = `${CURRENT_YEAR}-12-31`;
  for (const input of [$start, $end]) {
    input.min = CURRENT_YEAR ? min : '';
    input.max = CURRENT_YEAR ? max : '';
    if (input.value && !input.value.startsWith(`${CURRENT_YEAR}-`)) input.value = '';
  }
}

async function loadVacationYears(){
  const { data, error } = await supabase.rpc('vacation_years_list');
  const active = !error && Array.isArray(data)
    ? data.filter(row => row.is_active).map(row => Number(row.year)).filter(Number.isFinite)
    : [2026];
  ACTIVE_YEARS = [...new Set(active)].sort((a,b) => a-b);
  if (!ACTIVE_YEARS.length) throw new Error('No hay periodos vacacionales activos.');
  $year.replaceChildren(
    new Option('Selecciona un año…', '', true, true),
    ...ACTIVE_YEARS.map(year => new Option(String(year), String(year)))
  );
  $year.options[0].disabled = true;
  $year.disabled = false;
  syncYearUi();
}

async function loadEmployeeVacationRows(empId, year = CURRENT_YEAR){
  const rpc = await supabase.rpc('vacation_requests_get', { emp_id: empId });
  if(!rpc.error && Array.isArray(rpc.data)) {
    return rpc.data.filter(r => String(r.start_date || '').startsWith(`${year}-`));
  }

  const fb = await supabase
    .from('vacation_requests')
    .select('id, employee_id, start_date, end_date, status, created_at, biz_days')
    .eq('employee_id', empId)
    .gte('start_date', `${year}-01-01`)
    .lte('end_date', `${year}-12-31`)
    .order('start_date', { ascending: true });

  if (fb.error) throw fb.error;
  return fb.data || [];
}

function computeVisibleRemaining(summary, rows){
  const cupoVis = (typeof summary?.available === 'number')
    ? summary.available
    : (typeof summary?.cupo_visible === 'number')
      ? summary.cupo_visible
      : ((summary?.base_entitlement ?? summary?.cupo_2026 ?? 0) + (summary?.carryover ?? 0));

  const discountStatuses = new Set(['Pendiente', 'Pre-aprobado', 'Aprobado']);
  let discountedDays = 0;
  for (const r of (rows || [])) {
    if (!discountStatuses.has(String(r?.status || '').trim())) continue;
    const biz = Number(r?.biz_days);
    discountedDays += Number.isFinite(biz) && biz > 0 ? biz : countDaysInclusive(r?.start_date, r?.end_date);
  }

  // Las altas administrativas pueden exceder el saldo. Mostrar el resultado
  // real permite identificar el déficit (por ejemplo, 22 - 24 = -2).
  return cupoVis - discountedDays;
}

// Un colaborador contratado dentro del periodo no genera saldo en ese mismo
// año. Esta comprobación mantiene la pantalla consistente mientras Supabase
// devuelve el saldo y también protege contra datos históricos mal calculados.
function isEligibleInSelectedYear(summary, year){
  const eligibleFrom = String(summary?.eligible_from || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eligibleFrom)) return true;
  return eligibleFrom <= `${year}-12-31`;
}

function lastDayOfMonth(date){
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}
function toISO(date){
  const y = date.getFullYear();
  const m = String(date.getMonth()+1).padStart(2,'0');
  const d = String(date.getDate()).padStart(2,'0');
  return `${y}-${m}-${d}`;
}

async function loadJsPdf(){
  const mod = await import("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm");
  return mod.jsPDF || mod.default?.jsPDF || mod.default;
}

function buildSafeFilename(name){
  return String(name || 'vale_vacaciones').replace(/[^a-zA-Z0-9_-]+/g, '_');
}

// ==== Render helpers ====
function renderEmployees(list){
  if(!list || list.length === 0){
    $emp.innerHTML = '<option value="">(Sin coincidencias)</option>';
    return;
  }
  $emp.innerHTML =
    '<option value="">Selecciona tu nombre…</option>' +
    list.map(e => `<option value="${e.id}">${e.nombre}</option>`).join('');
}
function renderWarehouses(){
  const coll = new Intl.Collator('es-MX');
  const uniq = Array.from(new Set(EMPLOYEES.map(e => e.bodega ?? '(Sin bodega)'))).sort(coll.compare);
  $wh.innerHTML = [
    `<option value="">Todas las bodegas</option>`,
    ...uniq.map(b => `<option value="${b}">${b}</option>`)
  ].join('');
}

function applyFilter(){
  const q = norm($search.value);
  const selectedBod = $wh.value;

  let list = EMPLOYEES;
  if (selectedBod) {
    list = list.filter(e => (e.bodega ?? '(Sin bodega)') === selectedBod);
  }
  if (q) {
    list = list.filter(e => norm(e.nombre).includes(q));
  }
  renderEmployees(list);
}

async function loadEmployees(){
  const rpc = await supabase.rpc('employees_public_v2');

  if (rpc.error || !Array.isArray(rpc.data)) {
    showMsg('Error cargando colaboradores: ' + (rpc.error?.message || 'sin datos'));
    return;
  }

  EMPLOYEES = rpc.data.map(r => ({
    id: r.id,
    nombre: r.nombre,
    bodega: r.bodega ?? null,
    departamento: r.departamento ?? null,
    localizacion: r.localizacion ?? null
  }));

  renderWarehouses();
  applyFilter();
  showMsg('', true);
}

async function loadEmployeeInfo(empId){
  if (empId !== CURRENT_EMP) return;
  const year = CURRENT_YEAR;

  const { data: infoArr, error: e1 } = await supabase.rpc('employees_info', { emp_id: empId });
  if (empId !== CURRENT_EMP || year !== CURRENT_YEAR) return;
  if(e1){ showMsg('No se pudo leer información del colaborador: ' + e1.message); return; }
  const info = (infoArr && infoArr[0]) ? infoArr[0] : null;

  // El saldo del periodo permite planear antes de la fecha de elegibilidad.
  let { data: sumArr, error: e2 } = await supabase.rpc('vac_employee_year_balance', {
    p_emp_id: empId,
    p_year: year,
    p_exclude_request: null
  });
  if (e2 && year === 2026) {
    const legacy = await supabase.rpc('employees_vac_summary_2026', { emp_id: empId });
    e2 = legacy.error;
    sumArr = (legacy.data || []).map(s => ({
      year: 2026,
      base_entitlement: s.cupo_2026,
      carryover: 0,
      available: s.cupo_visible,
      used: s.usado_2026,
      remaining: s.restante_visible,
      eligible_from: s.elegible_desde,
      is_active: true
    }));
  }
  if (empId !== CURRENT_EMP || year !== CURRENT_YEAR) return;
  if(e2){ showMsg('No se pudo leer el resumen de vacaciones: ' + e2.message); return; }
  const summary = (sumArr && sumArr[0]) ? sumArr[0] : {
    base_entitlement: 0, carryover: 0, available: 0, used: 0, remaining: 0, eligible_from: null
  };

  let requestRows = [];
  let requestRowsLoaded = false;
  try {
    requestRows = await loadEmployeeVacationRows(empId, year);
    requestRowsLoaded = true;
  } catch (_e) {
    requestRows = [];
  }
  if (empId !== CURRENT_EMP || year !== CURRENT_YEAR) return;

  $loc.textContent      = info?.localizacion ?? '-';
  $dep.textContent      = info?.departamento ?? '-';
  $bod.textContent      = info?.bodega ?? '-';
  $ingreso.textContent  = fmt(info?.fecha_ingreso);

  if ($antig) {
    $antig.textContent = yearsMonthsLabel(info?.fecha_ingreso, new Date());
  }

  const eligibleThisYear = isEligibleInSelectedYear(summary, year);
  const baseEntitlement = summary?.base_entitlement ?? summary?.cupo_2026 ?? 0;
  const available = summary?.available ?? summary?.cupo_visible ?? 0;
  $cupo.textContent = eligibleThisYear ? baseEntitlement : 0;
  $carryover.textContent = eligibleThisYear ? (summary?.carryover ?? 0) : 0;
  $available.textContent = eligibleThisYear ? available : 0;
  $usado.textContent = summary?.used ?? summary?.usado_2026 ?? 0;
  const backendRemaining = summary?.remaining ?? summary?.restante_visible ?? summary?.restante_2026 ?? 0;
  $restante.textContent = eligibleThisYear
    ? (requestRowsLoaded ? computeVisibleRemaining(summary, requestRows) : backendRemaining)
    : 0;
  $eligible.textContent = fmt(summary?.eligible_from);

  showMsg('', true);
  $empInfo.hidden = false;
}

async function generateVacationPdf(reqId){
  try {
    showMsg('Generando PDF…', true);

    const { data, error } = await supabase.rpc('vacation_request_prepare_pdf', { req_id: reqId });
    if (error) throw error;

    const row = Array.isArray(data) ? data[0] : null;
    if (!row) throw new Error('No se recibieron datos para el PDF.');

    const jsPDF = await loadJsPdf();

    // Carta vertical completa, pero el vale ocupa solo la mitad superior.
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'letter'
    });

    const pageW = 215.9;
    const pageH = 279.4;
    const boxX = 7;
    const boxY = 7;
    const boxW = pageW - 14;
    const boxH = 132;
    const leftX = boxX + 8;
    const rightX = boxX + (boxW / 2) + 4;
    const colW = (boxW / 2) - 12;
    const lineGap = 11;

    doc.setDrawColor(0, 49, 83);
    doc.setLineWidth(0.6);
    doc.roundedRect(boxX, boxY, boxW, boxH, 3, 3);
    doc.line(boxX + (boxW / 2), boxY + 26, boxX + (boxW / 2), boxY + 96);

    try {
      const logo = await fetch(new URL('./limsa-logo.png', import.meta.url));
      if (logo.ok) {
        const png = new Uint8Array(await logo.arrayBuffer());
        const { width, height } = doc.getImageProperties(png);
        doc.addImage(png, 'PNG', boxX + 8, boxY + 7, 32, 32 * height / width);
      }
    } catch (_e) {
      // Si falla la imagen, el PDF sigue.
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(14);
    doc.text('VALE DE VACACIONES', pageW / 2, boxY + 13, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(`Folio: ${row.folio || '-'}`, boxX + boxW - 8, boxY + 9, { align: 'right' });
    doc.text(`Impresión: ${fmtDateTime(row.printed_at)}`, boxX + boxW - 8, boxY + 14, { align: 'right' });

    doc.setLineWidth(0.4);
    doc.line(boxX + 6, boxY + 18, boxX + boxW - 6, boxY + 18);

    function writeField(x, y, label, value, width = colW) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(label, x, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const safeValue = String(value ?? '-');
      const lines = doc.splitTextToSize(safeValue, width);
      doc.text(lines, x, y + 4.2);
      const h = Math.max(6, lines.length * 3.8 + 1.5);
      doc.line(x, y + h + 2, x + width, y + h + 2);
      return h + 7;
    }

    let yL = boxY + 29;
    yL += writeField(leftX, yL, 'NOMBRE', row.nombre, colW);
    yL += writeField(leftX, yL, 'FECHA DE INGRESO', fmtLong(row.fecha_ingreso), colW);
    yL += writeField(leftX, yL, 'DÍAS QUE CORRESPONDEN', row.dias_corresponden, colW);
    yL += writeField(leftX, yL, 'DÍAS A DISFRUTAR', row.dias_disfrutar, colW);

    let yR = boxY + 29;
    yR += writeField(rightX, yR, 'A PARTIR DEL', fmtLong(row.start_date), colW);
    yR += writeField(rightX, yR, 'HASTA EL', fmtLong(row.end_date), colW);
    yR += writeField(rightX, yR, 'REGRESA A LABORAR EL', fmtLong(row.return_date), colW);

    const notesY = boxY + 98;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const note = 'Este vale ampara la autorización del periodo vacacional solicitado por el colaborador.';
    doc.text(doc.splitTextToSize(note, boxW - 16), boxX + 8, notesY);

    const sigY = boxY + boxH - 16;
    const sigW = 48;
    function signLine(cx, label){
      doc.line(cx - (sigW / 2), sigY, cx + (sigW / 2), sigY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(label, cx, sigY + 4.2, { align: 'center', maxWidth: sigW + 6 });
    }

    signLine(46, 'FIRMA DEL COLABORADOR');
    signLine(pageW / 2, 'FIRMA DEL JEFE');
    signLine(pageW - 46, 'FIRMA DE PERSONAL');

    const fileName = `${row.folio || 'vale_vacaciones'}_${buildSafeFilename(row.nombre)}.pdf`;
    doc.save(fileName);

    showMsg(`PDF generado. Folio ${row.folio || '-'}.`, true);
    if ($emp.value === CURRENT_EMP) {
      await loadMine(CURRENT_EMP);
    }
  } catch (err) {
    showMsg('No se pudo generar el PDF: ' + (err?.message || JSON.stringify(err)));
  }
}

async function loadMine(empId){
  if (empId !== CURRENT_EMP) return;

  $my.innerHTML = 'Cargando…';

  let rows = null, err = null;
  const rpc = await supabase.rpc('vacation_requests_get', { emp_id: empId });
  if (empId !== CURRENT_EMP) return;

  if(!rpc.error && rpc.data){
    rows = rpc.data.filter(r => String(r.start_date || '').startsWith(`${CURRENT_YEAR}-`));
  } else {
    const s = await supabase
      .from('vacation_requests')
      .select('id, employee_id, start_date, end_date, status, created_at, pdf_folio, printed_at, print_count')
      .eq('employee_id', empId)
      .gte('start_date', `${CURRENT_YEAR}-01-01`)
      .lte('end_date', `${CURRENT_YEAR}-12-31`)
      .order('start_date', { ascending: true });
    if (empId !== CURRENT_EMP) return;
    rows = s.data; err = s.error;
  }


  let coveragesByReq = {};
  if (!err && rows?.length) {
    try {
      const { data: covRows, error: covErr } = await supabase.rpc('vacation_request_coverages_for_employee', { p_emp_id: empId });
      if (!covErr) {
        for (const c of (covRows || [])) {
          if (!coveragesByReq[c.request_id]) coveragesByReq[c.request_id] = [];
          coveragesByReq[c.request_id].push(c);
        }
        for (const reqId of Object.keys(coveragesByReq)) {
          coveragesByReq[reqId].sort((a,b) => String(a.cover_start_date).localeCompare(String(b.cover_start_date)));
        }
      }
    } catch(_e) {}
  }

  if(err){
    $my.textContent = 'Error: ' + (err.message || JSON.stringify(err));
    return;
  }
  if(!rows || rows.length === 0){
    $my.textContent = `Sin solicitudes para ${CURRENT_YEAR}.`;
    return;
  }

  $my.innerHTML = rows.map(r => {
    const days = (typeof r.biz_days === 'number') ? r.biz_days : null;
    const daysTxt = (days !== null) ? ` (${days} días)` : '';
    const canDelete = (r.status === 'Pendiente');
    const canPrint = (r.status === 'Aprobado');
    const delBtn = canDelete ? `<button class="btn-link" data-del="${r.id}">Borrar</button>` : '';
    const pdfLabel = r.pdf_folio ? 'Reimprimir solicitud PDF' : 'Generar solicitud de Vacaciones en PDF';
    const pdfBtn = canPrint ? `<button class="btn-link" data-pdf="${r.id}">${pdfLabel}</button>` : '';
    const printInfo = r.pdf_folio
      ? `<small>Folio: ${escapeHtml(r.pdf_folio)} · Impreso: ${escapeHtml(fmtDateTime(r.printed_at))} · Impresiones: ${escapeHtml(r.print_count ?? 0)}</small>`
      : '';

    const reqCoverages = coveragesByReq[r.id] || [];
    const coverInfo = (r.status === 'Aprobado')
      ? (reqCoverages.length
          ? `<div><small>Coberturas:</small><div>${reqCoverages.map(c => `<small>• <strong>${escapeHtml(c.cover_name || '')}</strong> (${escapeHtml(initials(c.cover_name || ''))}) — ${escapeHtml(c.cover_start_date)} a ${escapeHtml(c.cover_end_date)}</small>`).join('<br>')}</div>`
          : `<div><small>Coberturas: <strong>Sin cobertura</strong></small></div>`)
      : '';

    return `
      <div class="req">
        <div><strong>${fmt(r.start_date)} → ${fmt(r.end_date)}</strong>${daysTxt}</div>
        <small>Estado: ${escapeHtml(r.status)}</small>
        ${coverInfo}
        ${printInfo ? `<div>${printInfo}</div>` : ''}
        <div class="req-actions">${delBtn} ${pdfBtn}</div>
      </div>
    `;
  }).join('');

  $my.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', async (ev) => {
      const reqId = ev.currentTarget.getAttribute('data-del');
      if(!confirm('¿Borrar esta solicitud pendiente?')) return;

      const { data, error } = await supabase.rpc('vacation_requests_delete', {
        req_id: reqId,
        emp_id: $emp.value
      });
      if(error){
        showMsg('No se pudo borrar: ' + (error.message || JSON.stringify(error)));
        return;
      }
      showMsg(data ? 'Solicitud borrada.' : 'No se pudo borrar (¿ya no está Pendiente?).', !!data);
      if ($emp.value === CURRENT_EMP) {
        await loadMine(CURRENT_EMP);
        await loadEmployeeInfo(CURRENT_EMP);
      }
    });
  });

  $my.querySelectorAll('[data-pdf]').forEach(btn => {
    btn.addEventListener('click', async (ev) => {
      const reqId = ev.currentTarget.getAttribute('data-pdf');
      await generateVacationPdf(reqId);
    });
  });
}

async function submitRequest(){
  if (!CURRENT_YEAR) return showMsg('Primero selecciona el año.');
  const empId = $emp.value;
  const s = $start.value;
  const t = $end.value;
  if(!empId) return showMsg('Selecciona tu nombre.');
  if(!s || !t) return showMsg('Completa las fechas.');
  if(s > t) return showMsg('La fecha de inicio no puede ser posterior al fin.');
  if (!s.startsWith(`${CURRENT_YEAR}-`) || !t.startsWith(`${CURRENT_YEAR}-`)) {
    return showMsg(`Las fechas deben pertenecer al periodo ${CURRENT_YEAR}.`);
  }

  $submit.disabled = true;

  const ins = await supabase.rpc('vacation_requests_create', { emp_id: empId, s, e: t });
  if(ins.error){
    const { error } = await supabase
      .from('vacation_requests')
      .insert({ employee_id: empId, start_date: s, end_date: t, status: 'Pendiente' });
    if(error){
      showMsg('No se pudo registrar: ' + (error.message || JSON.stringify(error)));
      $submit.disabled = false;
      return;
    }
  }

  showMsg('Solicitud registrada correctamente.', true);
  await loadMine(empId);
  await loadEmployeeInfo(empId);
  $submit.disabled = false;
}

// ==== Eventos UI ====
$search.addEventListener('input', applyFilter);
$search.addEventListener('keydown', (ev) => {
  if(ev.key === 'Enter'){
    const opts = $emp.querySelectorAll('option');
    if(opts.length > 1 && opts[1].value){
      $emp.value = opts[1].value;
      $emp.dispatchEvent(new Event('change'));
    }
  }
});

$wh.addEventListener('change', () => {
  $emp.value = '';
  CURRENT_EMP = null;
  $empInfo.hidden = true;
  $my.innerHTML = '';
  showMsg('', true);
  $start.value = '';
  $end.value = '';
  applyFilter();
});

$year.addEventListener('change', async () => {
  syncYearUi();
  showMsg('', true);
  if (CURRENT_EMP) {
    $empInfo.hidden = true;
    await loadEmployeeInfo(CURRENT_EMP);
    await loadMine(CURRENT_EMP);
  }
});

$emp.addEventListener('change', async (e) => {
  const id = e.target.value;

  $empInfo.hidden = true;
  $my.innerHTML = '';
  showMsg('', true);
  $start.value = '';
  $end.value = '';
  $submit.disabled = !!id;

  if(id){
    CURRENT_EMP = id;
    $my.textContent = 'Cargando…';
    await loadEmployeeInfo(id);
    await loadMine(id);
    if ($emp.value === CURRENT_EMP) $submit.disabled = false;
  } else {
    CURRENT_EMP = null;
    $submit.disabled = false;
  }
});

$start.addEventListener('change', () => {
  const s = $start.value;
  if(!s) return;

  const [yy, mm, dd] = s.split('-').map(Number);
  const startDate = new Date(yy, mm-1, dd);

  const candidate = new Date(startDate);
  candidate.setDate(candidate.getDate() + 3);

  if (candidate.getMonth() !== startDate.getMonth() || candidate.getFullYear() !== startDate.getFullYear()) {
    const eom = lastDayOfMonth(startDate);
    candidate.setFullYear(eom.getFullYear(), eom.getMonth(), eom.getDate());
  }

  const startISO = toISO(startDate);
  const endISO   = toISO(candidate);
  $end.min = startISO;
  $end.value = endISO;

  if (typeof $end.showPicker === 'function') {
    try { $end.showPicker(); } catch(_ ) {}
  } else {
    $end.focus();
  }
});

$submit.addEventListener('click', submitRequest);

async function init(){
  try {
    await loadVacationYears();
    await loadEmployees();
  } catch (error) {
    showMsg('No se pudo iniciar: ' + (error?.message || error));
  }
}

init();

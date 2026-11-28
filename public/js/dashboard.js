const SUPABASE = window.IR_SUPABASE_CONFIG || {};

async function fetchIncidentRows() {
  if (!SUPABASE.url || !SUPABASE.anonKey) throw new Error('Database connection is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in Netlify environment variables, then redeploy.');
  const response = await fetch(`${SUPABASE.url}/rest/v1/incidents?select=*&order=created_at.desc`, {
    headers: { apikey: SUPABASE.anonKey, Authorization: `Bearer ${SUPABASE.anonKey}` }
  });
  if (!response.ok) throw new Error(`Supabase returned ${response.status}`);
  return response.json();
}

const colors = ['#4479c7','#e39a25','#4f9d75','#8a67c8','#c9504b','#56a7bd','#7a8799'];
let records = [], map, markerLayer;

async function loadRecords() {
  try {
    const rows = await fetchIncidentRows();
    records = rows.map(row => ({
      id: row.id, irNumber: row.ir_number, dateTime: row.date_time,
      nature: row.nature, place: row.place, landmark: row.landmark,
      severity: row.severity, coordinates: row.gis_coordinates,
      patients: row.patients || [], photos: row.photos || [],
      responders: row.responders || [], commandPersonnel: row.command_personnel || [],
      raw: row
    }));
  } catch (error) {
    console.error(error);
    const status = document.querySelector('.status strong');
    if (status) status.textContent = 'Configuration needed';
    const recentRows = document.getElementById('recent-rows');
    if (recentRows) recentRows.innerHTML = `<tr><td colspan="5">${escapeHtml(error.message)}</td></tr>`;
  }
  renderDashboard();
}

function isWithinPeriod(record) {
  const period = document.getElementById('period').value;
  if (period === 'all') return true;
  const date = new Date(record.dateTime);
  const now = new Date();
  return period === 'month'
    ? date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()
    : date.getFullYear() === now.getFullYear();
}

function getFilteredRecords() {
  const type = document.getElementById('type-filter').value;
  return records.filter(record => isWithinPeriod(record) && (type === 'all' || record.nature === type));
}

function renderDashboard() {
  const filtered = getFilteredRecords();
  const victims = filtered.reduce((sum, record) => sum + record.patients.length, 0);
  const transported = filtered.reduce((sum, record) => sum + record.patients.filter(patient => String(patient.hospitalized).toLowerCase() === 'yes').length, 0);
  const critical = filtered.filter(record => /high|critical|disaster/i.test(record.severity)).length;

  document.getElementById('total-incidents').textContent = filtered.length;
  document.getElementById('total-victims').textContent = victims;
  document.getElementById('hospital-transports').textContent = transported;
  document.getElementById('critical-count').textContent = critical;
  document.getElementById('chart-total').textContent = `${filtered.length} records`;
  document.getElementById('last-updated').textContent = new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});

  populateTypes();
  drawChart(filtered);
  drawMap(filtered);
  drawRecent(filtered);
}

function populateTypes() {
  const select = document.getElementById('type-filter');
  const current = select.value;
  const types = [...new Set(records.map(record => record.nature).filter(Boolean))].sort();
  select.innerHTML = '<option value="all">All incident types</option>' + types.map(type => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join('');
  if ([...select.options].some(option => option.value === current)) select.value = current;
}

function drawChart(filtered) {
  const canvas = document.getElementById('incident-chart');
  const context = canvas.getContext('2d');
  const counts = {};
  filtered.forEach(record => { const type = record.nature || 'Unclassified'; counts[type] = (counts[type] || 0) + 1; });
  const entries = Object.entries(counts).sort((a,b) => b[1]-a[1]).slice(0,7);

  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 500;
  const height = 260;
  canvas.width = width * ratio; canvas.height = height * ratio;
  context.setTransform(ratio,0,0,ratio,0,0);
  context.clearRect(0,0,width,height); context.font='10px Arial';

  if (!entries.length) { context.fillStyle='#98a2b3'; context.fillText('No incident records found', 20, 125); return; }
  const max = Math.max(...entries.map(entry => entry[1]), 1);
  const left = 42, bottom = 230, chartWidth = width-left-20, chartHeight=180;
  context.strokeStyle='#edf0f4'; context.beginPath();
  for(let i=0;i<=4;i++){const y=bottom-(chartHeight*i/4);context.moveTo(left,y);context.lineTo(left+chartWidth,y)} context.stroke();

  const gap=18, barWidth=Math.max(18,(chartWidth-gap*(entries.length+1))/entries.length);
  entries.forEach(([label,count],index) => {
    const x=left+gap+index*(barWidth+gap);
    const barHeight=chartHeight*count/max;
    context.fillStyle=colors[index%colors.length]; context.fillRect(x,bottom-barHeight,barWidth,barHeight);
    context.fillStyle='#66758a'; context.textAlign='center'; context.fillText(count,x+barWidth/2,bottom-barHeight-7);
    const short=label.length>12?label.slice(0,11)+'…':label;
    context.fillText(short,x+barWidth/2,bottom+18);
  });
}

function initMap() {
  map = L.map('incident-map').setView([14.435439,121.449593],12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap'}).addTo(map);
  markerLayer=L.layerGroup().addTo(map);
}

function drawMap(filtered) {
  if (!map) initMap();
  markerLayer.clearLayers();
  const positions=[];
  filtered.forEach(record => {
    if (!record.coordinates?.lat || !record.coordinates?.lng) return;
    const types=[...new Set(filtered.map(item=>item.nature||'Unclassified'))];
    const index=types.indexOf(record.nature||'Unclassified');
    const color=colors[index%colors.length];
    const icon=L.divIcon({className:'',html:`<div style="width:15px;height:15px;border:3px solid white;border-radius:50%;background:${color};box-shadow:0 2px 7px rgba(0,0,0,.35)"></div>`,iconSize:[15,15]});
    L.marker([record.coordinates.lat,record.coordinates.lng],{icon}).bindPopup(`<b>${escapeHtml(record.irNumber)}</b><br>${escapeHtml(record.nature)}<br>${escapeHtml(record.place||'')}`).addTo(markerLayer);
    positions.push([record.coordinates.lat,record.coordinates.lng]);
  });
  if(positions.length>1)map.fitBounds(positions,{padding:[20,20],maxZoom:14});

  const types=[...new Set(filtered.map(item=>item.nature||'Unclassified'))].slice(0,6);
  document.getElementById('legend').innerHTML=types.map((type,index)=>`<span class="legend-item"><i class="legend-dot" style="background:${colors[index%colors.length]}"></i>${escapeHtml(type)}</span>`).join('');
}

function drawRecent(filtered) {
  const rows=[...filtered].sort((a,b)=>new Date(b.dateTime)-new Date(a.dateTime)).slice(0,6);
  document.getElementById('recent-rows').innerHTML=rows.length?rows.map(record=>`<tr><td><b>${escapeHtml(record.irNumber)}</b></td><td>${escapeHtml(record.nature||'Unclassified')}</td><td>${escapeHtml(record.place||record.landmark||'—')}</td><td><span class="severity">${escapeHtml(record.severity||'Low')}</span></td><td>${record.dateTime?new Date(record.dateTime).toLocaleString([],{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—'}</td></tr>`).join(''):'<tr><td colspan="5">No incident records found.</td></tr>';
}

function escapeHtml(value){return String(value??'').replace(/[&<>'"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]))}

let selectedRecord = null;

function showViewerSection(section) {
  const dashboardView = document.getElementById('dashboard-view');
  const recordsView = document.getElementById('records-view');
  if (!dashboardView || !recordsView) return;
  dashboardView.hidden = section !== 'dashboard';
  recordsView.hidden = section !== 'records';
  document.querySelectorAll('.sidebar nav a').forEach(link => link.classList.toggle('active', link.dataset.view === section));
  if (section === 'records') renderRecordsTable();
  history.replaceState(null, '', section === 'records' ? '#records' : '#dashboard');
}

function getRecordFilteredRows() {
  const search = (document.getElementById('record-search')?.value || '').toLowerCase();
  const period = document.getElementById('record-period')?.value || 'all';
  const now = new Date();
  return records.filter(record => {
    const haystack = `${record.irNumber} ${record.nature} ${record.place} ${record.landmark} ${record.severity}`.toLowerCase();
    if (search && !haystack.includes(search)) return false;
    if (period === 'all') return true;
    const date = new Date(record.dateTime);
    if (period === 'month') return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
    return date.getFullYear() === now.getFullYear();
  });
}

function renderRecordsTable() {
  const tbody = document.getElementById('records-rows');
  if (!tbody) return;
  const rows = getRecordFilteredRows();
  tbody.innerHTML = rows.length ? rows.map(record => `
    <tr>
      <td><b>${escapeHtml(record.irNumber)}</b></td>
      <td>${record.dateTime ? escapeHtml(new Date(record.dateTime).toLocaleString()) : '—'}</td>
      <td>${escapeHtml(record.nature || 'Unclassified')}</td>
      <td>${escapeHtml(record.place || record.landmark || '—')}</td>
      <td><span class="severity">${escapeHtml(record.severity || 'Low')}</span></td>
      <td><button type="button" class="record-action" onclick="openReportModal(${record.id})">View / Download</button></td>
    </tr>`).join('') : '<tr><td colspan="6">No incident records found.</td></tr>';
}

function openReportModal(id) {
  selectedRecord = records.find(record => Number(record.id) === Number(id));
  if (!selectedRecord) return;
  document.getElementById('report-download-modal').hidden = false;
  document.getElementById('record-modal-title').textContent = `Incident Report — ${selectedRecord.irNumber || 'Unknown'}`;
  const patients = Array.isArray(selectedRecord.patients) ? selectedRecord.patients : [];
  document.getElementById('record-modal-content').innerHTML = `
    <div class="record-summary"><div><b>Nature</b><span>${escapeHtml(selectedRecord.nature || '—')}</span></div><div><b>Date / Time</b><span>${escapeHtml(selectedRecord.dateTime || '—')}</span></div><div><b>Location</b><span>${escapeHtml(selectedRecord.place || '—')}</span></div><div><b>Severity</b><span>${escapeHtml(selectedRecord.severity || '—')}</span></div></div>
    <h3>Patients (${patients.length})</h3>
    ${patients.length ? patients.map((patient, index) => `<div class="patient-summary"><b>Patient ${index + 1}: ${escapeHtml(patient.name || 'Unnamed')}</b><p>Age/Sex: ${escapeHtml(patient.age || '—')} / ${escapeHtml(patient.gender || '—')} · Hospitalized: ${escapeHtml(patient.hospitalized || '—')}</p><p>BP: ${escapeHtml(patient.bp || '—')} · HR: ${escapeHtml(patient.hr || '—')} · SpO2: ${escapeHtml(patient.spo2 || '—')} · GCS: ${escapeHtml(patient.gcs || '—')}</p><p>First aid: ${escapeHtml(patient.firstAid || 'None')}</p></div>`).join('') : '<p>No patient details recorded.</p>'}`;
}

function closeReportModal() {
  document.getElementById('report-download-modal').hidden = true;
  selectedRecord = null;
}

function downloadSelectedReport() {
  if (!selectedRecord) return;
  const printWindow = window.open('', '_blank', 'width=900,height=700');
  if (!printWindow) return;
  const patients = Array.isArray(selectedRecord.patients) ? selectedRecord.patients : [];
  printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(selectedRecord.irNumber)}</title><style>body{font-family:Arial,sans-serif;color:#172033;margin:32px}h1{border-bottom:3px solid #1c6fd1;padding-bottom:12px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.box{border:1px solid #ccd4df;padding:10px}.patient{border:1px solid #ccd4df;padding:12px;margin:10px 0}.print{position:fixed;right:20px;top:20px;padding:10px 16px}@media print{.print{display:none}}</style></head><body><button class="print" onclick="window.print()">Print / Save PDF</button><h1>Famy MDRRMO Incident Report</h1><h2>${escapeHtml(selectedRecord.irNumber)}</h2><div class="grid"><div class="box"><b>Date / Time</b><br>${escapeHtml(selectedRecord.dateTime || '—')}</div><div class="box"><b>Nature</b><br>${escapeHtml(selectedRecord.nature || '—')}</div><div class="box"><b>Place</b><br>${escapeHtml(selectedRecord.place || '—')}</div><div class="box"><b>Severity</b><br>${escapeHtml(selectedRecord.severity || '—')}</div></div><h3>Patient Information</h3>${patients.length ? patients.map((patient,index)=>`<div class="patient"><b>Patient ${index+1}: ${escapeHtml(patient.name||'Unnamed')}</b><p>Age/Sex: ${escapeHtml(patient.age||'—')} / ${escapeHtml(patient.gender||'—')} · Hospitalized: ${escapeHtml(patient.hospitalized||'—')}</p><p>BP: ${escapeHtml(patient.bp||'—')} · HR: ${escapeHtml(patient.hr||'—')} · SpO2: ${escapeHtml(patient.spo2||'—')} · GCS: ${escapeHtml(patient.gcs||'—')}</p><p>First aid: ${escapeHtml(patient.firstAid||'None')}</p></div>`).join('') : '<p>No patient details recorded.</p>'}</body></html>`);
  printWindow.document.close();
}

function downloadAllRecordsCSV() {
  const rows = getRecordFilteredRows();
  if (!rows.length) return alert('No incident reports available to export.');
  const headers = ['IR Number','Date Time','Nature','Place','Landmark','Severity','Patients Count','Responders','Command Personnel'];
  const csvRows = rows.map(record => [record.irNumber, record.dateTime, record.nature, record.place, record.landmark, record.severity, Array.isArray(record.patients) ? record.patients.length : 0, record.responders?.length || 0, record.commandPersonnel?.length || 0]);
  const escapeCSV = value => `"${String(value ?? '').replaceAll('"','""')}"`;
  const csv = [headers, ...csvRows].map(row => row.map(escapeCSV).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Famy_Incident_Reports_${new Date().toISOString().slice(0,10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

document.getElementById('refresh').addEventListener('click',loadRecords);
document.getElementById('period').addEventListener('change',renderDashboard);
document.getElementById('type-filter').addEventListener('change',renderDashboard);
document.getElementById('record-search')?.addEventListener('input',renderRecordsTable);
document.getElementById('record-period')?.addEventListener('change',renderRecordsTable);
document.getElementById('export-all')?.addEventListener('click',downloadAllRecordsCSV);
document.getElementById('download-record-pdf')?.addEventListener('click',downloadSelectedReport);
window.addEventListener('resize',()=>drawChart(getFilteredRecords()));
if (location.hash === '#records') showViewerSection('records');
loadRecords();
setInterval(loadRecords,60000);

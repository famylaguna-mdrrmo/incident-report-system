const fs = require('fs');
const path = require('path');

const dataDirectory = process.env.LOCAL_DATA_DIRECTORY
  ? path.resolve(process.env.LOCAL_DATA_DIRECTORY)
  : path.join(__dirname, '..', 'data');
const dataFile = process.env.LOCAL_DATA_FILE
  ? path.resolve(process.env.LOCAL_DATA_FILE)
  : path.join(dataDirectory, 'desktop-data.json');

function ensureStore() {
  if (!fs.existsSync(dataDirectory)) fs.mkdirSync(dataDirectory, { recursive: true });
  if (!fs.existsSync(dataFile)) fs.writeFileSync(dataFile, JSON.stringify({ incidents: [], system_master_data: [] }, null, 2));
}

function readStore() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  } catch {
    return { incidents: [], system_master_data: [] };
  }
}

function writeStore(store) {
  ensureStore();
  const temporaryFile = `${dataFile}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(store, null, 2));
  fs.renameSync(temporaryFile, dataFile);
}

function sortIncidents(store) {
  return [...store.incidents].sort((a, b) => Number(b.id) - Number(a.id));
}

module.exports = {
  dataFile,
  getIncidents() {
    return sortIncidents(readStore());
  },
  getIncident(id) {
    return readStore().incidents.find(item => Number(item.id) === Number(id)) || null;
  },
  createIncident(report) {
    const store = readStore();
    const nextId = store.incidents.reduce((highest, item) => Math.max(highest, Number(item.id) || 0), 0) + 1;
    const row = {
      id: nextId,
      ir_number: report.irNumber,
      date_time: report.dateTime,
      nature: report.nature,
      place: report.place,
      landmark: report.landmark,
      severity: report.severity,
      gis_coordinates: report.gisCoordinates,
      patients: report.patients || [],
      photos: report.photos || [],
      responders: report.responders || [],
      command_personnel: report.commandPersonnel || [],
      created_at: new Date().toISOString()
    };
    store.incidents.push(row);
    writeStore(store);
    return row;
  },
  deleteIncident(id) {
    const store = readStore();
    const remaining = store.incidents.filter(item => Number(item.id) !== Number(id));
    if (remaining.length === store.incidents.length) return false;
    store.incidents = remaining;
    writeStore(store);
    return true;
  },
  getMasterData() {
    return readStore().system_master_data;
  },
  createMasterData(category, itemValue) {
    const store = readStore();
    const nextId = store.system_master_data.reduce((highest, item) => Math.max(highest, Number(item.id) || 0), 0) + 1;
    const row = { id: nextId, category, item_value: itemValue };
    store.system_master_data.push(row);
    writeStore(store);
    return row;
  },
  deleteMasterData(id) {
    const store = readStore();
    const remaining = store.system_master_data.filter(item => Number(item.id) !== Number(id));
    if (remaining.length === store.system_master_data.length) return false;
    store.system_master_data = remaining;
    writeStore(store);
    return true;
  }
};

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const localStore = require('../../db/local-store');

const useLocalStore = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('your_neon');
const supabaseUrl = process.env.SUPABASE_URL?.trim();
const supabaseKey = process.env.SUPABASE_ANON_KEY?.trim();
const useSupabase = process.env.PC_DESKTOP === 'true' && !!supabaseUrl && !!supabaseKey;

function normalizeIncident(row) {
  if (row.ir_number) return row;
  return {
    id: row.id,
    ir_number: row.irNumber,
    date_time: row.dateTime,
    nature: row.nature,
    place: row.place,
    landmark: row.landmark,
    severity: row.severity,
    gis_coordinates: row.gisCoordinates,
    patients: row.patients,
    photos: row.photos,
    responders: row.responders,
    command_personnel: row.commandPersonnel,
    created_at: row.created_at
  };
}

async function supabaseRequest(resource, options = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${resource}`, {
    ...options,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) {
    const message = body?.message || body?.error || `Supabase returned ${response.status}`;
    throw new Error(message);
  }
  return body;
}

// Get all reports from Neon PostgreSQL
router.get('/', async (req, res) => {
  try {
    if (useSupabase) {
      const rows = await supabaseRequest('incidents?select=*&order=created_at.desc');
      return res.json(rows);
    }
    if (useLocalStore) return res.json(localStore.getIncidents());
    const query = 'SELECT * FROM incidents ORDER BY created_at DESC';
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (err) {
    console.error('Database fetch error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Save a new report to Neon PostgreSQL
router.post('/', async (req, res) => {
  try {
    if (useSupabase) {
      const report = req.body;
      const row = {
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
        command_personnel: report.commandPersonnel || []
      };
      const rows = await supabaseRequest('incidents', {
        method: 'POST',
        body: JSON.stringify(row),
        headers: { Prefer: 'return=representation' }
      });
      return res.status(200).json({ success: true, data: rows[0] || row });
    }
    if (useLocalStore) {
      const row = localStore.createIncident(req.body);
      return res.status(200).json({ success: true, data: normalizeIncident(row) });
    }

    const report = req.body;
    const query = `
      INSERT INTO incidents (
        ir_number, date_time, nature, place, landmark, severity, 
        gis_coordinates, patients, photos, responders, command_personnel
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *;
    `;
    const values = [
      report.irNumber,
      report.dateTime,
      report.nature,
      report.place,
      report.landmark,
      report.severity,
      report.gisCoordinates,
      JSON.stringify(report.patients),
      JSON.stringify(report.photos),
      JSON.stringify(report.responders),
      JSON.stringify(report.commandPersonnel)
    ];

    const result = await pool.query(query, values);
    res.status(200).json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error('Database insert error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get master data from Neon PostgreSQL
router.get('/master-data', async (req, res) => {
  try {
    if (useSupabase) {
      const rows = await supabaseRequest('system_master_data?select=*&order=id.asc');
      return res.json(rows);
    }
    if (useLocalStore) return res.json(localStore.getMasterData());
    const result = await pool.query('SELECT * FROM system_master_data');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching master data:', err);
    res.status(500).json({ error: err.message });
  }
});

// Save/Sync master data to Neon PostgreSQL
router.post('/master-data', async (req, res) => {
  try {
    const { category, itemValue } = req.body;
    if (useSupabase) {
      const rows = await supabaseRequest('system_master_data', {
        method: 'POST',
        body: JSON.stringify({ category, item_value: itemValue }),
        headers: { Prefer: 'return=representation' }
      });
      return res.status(200).json({ success: true, data: rows[0] || { category, item_value: itemValue } });
    }
    if (useLocalStore) {
      const row = localStore.createMasterData(category, itemValue);
      return res.status(200).json({ success: true, data: row });
    }
    const query = 'INSERT INTO system_master_data (category, item_value) VALUES ($1, $2) RETURNING *;';
    const result = await pool.query(query, [category, itemValue]);
    res.status(200).json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error('Error saving master data:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete master data item
router.delete('/master-data/:id', async (req, res) => {
  try {
    if (useSupabase) {
      await supabaseRequest(`system_master_data?id=eq.${encodeURIComponent(req.params.id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return res.status(200).json({ success: true });
    }
    if (useLocalStore) {
      if (!localStore.deleteMasterData(req.params.id)) return res.status(404).json({ error: 'Master data item not found' });
      return res.status(200).json({ success: true });
    }
    await pool.query('DELETE FROM system_master_data WHERE id = $1', [req.params.id]);
    res.status(200).json({ success: true });
  } catch (err) {
    console.error('Error deleting master data:', err);
    res.status(500).json({ error: err.message });
  }
});

// Delete an incident report from Neon PostgreSQL
router.delete('/:id', async (req, res) => {
  try {
    if (useSupabase) {
      await supabaseRequest(`incidents?id=eq.${encodeURIComponent(req.params.id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return res.status(200).json({ success: true });
    }
    if (useLocalStore) {
      if (!localStore.deleteIncident(req.params.id)) return res.status(404).json({ error: 'Incident report not found' });
      return res.status(200).json({ success: true });
    }
    await pool.query('DELETE FROM incidents WHERE id = $1', [req.params.id]);
    res.status(200).json({ success: true });
  } catch (err) {
    console.error('Error deleting incident:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
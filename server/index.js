const { initDB } = require('../db');
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Gedeelde bestanden (logo's, iconen, geluiden)
app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));

// Hoofdmap: landingspagina + de 3 spelmappen (/boerenbridge, /hoeist, /starfall)
app.use(express.static(path.join(__dirname, '..', 'public')));

// Nette routes voor de losse spellen (zodat /starfall ook zonder trailing slash werkt)
app.get('/boerenbridge', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'boerenbridge', 'index.html'));
});

app.get('/hoeist', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'hoeist', 'index.html'));
});

app.get('/starfall', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'starfall', 'index.html'));
});

// Simpele health-check voor je hostingplatform
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'roogs-games' });
});

app.listen(PORT, () => {
  console.log(`Roog's Games server draait op poort ${PORT}`);
});
app.listen(PORT, async () => {
  console.log(`Roog's Games server draait op poort ${PORT}`);
  await initDB();
});

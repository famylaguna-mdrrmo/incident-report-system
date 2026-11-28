const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

let serverProcess;

function startServer() {
  const { fork } = require('child_process');
  const serverPath = path.join(__dirname, '..', 'server', 'server.js');
  serverProcess = fork(serverPath, [], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PC_DESKTOP: 'true',
      PORT: '3000',
      SUPABASE_URL: 'https://wcgapxgylzckzmrehmgu.supabase.co',
      SUPABASE_ANON_KEY: 'sb_publishable_qRE5dTBaIu68bRuQ-9C20w_3mIWHrjz',
      LOCAL_DATA_DIRECTORY: path.join(app.getPath('userData'), 'data')
    },
    stdio: 'inherit'
  });
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Famy MDRRMO Incident System — PC Control',
    backgroundColor: '#eef2f7',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });

  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  await win.loadURL('http://127.0.0.1:3000/index.html');
}

async function serverIsRunning() {
  try {
    const response = await fetch('http://127.0.0.1:3000/api/health');
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await serverIsRunning()) return;
  startServer();
}

app.whenReady().then(async () => {
  await ensureServer();
  setTimeout(createWindow, 1500);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  if (serverProcess) serverProcess.kill();
});

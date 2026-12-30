import { app, BrowserWindow } from 'electron';

let mainWindow: BrowserWindow | null = null;

async function handleReady() {
  console.log('FinderBar ready');
  
  // Create main window
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    visible: false,
    resizable: false,
    movable: true,
    fullscreen: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0B1020',
    skipTaskbar: true,
  });

  mainWindow = win;
  
  // Load the renderer process (React app)
  await win.loadURL('http://localhost:5173');
  await win.webContents.setWindowOpenedProcess({});
  
  console.log('FinderBar started successfully');
}

// Initialize Electron
app.setAppUserModelId('com.finderbar.app');

// Handle app ready event
app.on('ready', handleReady);

// Handle app quit event
app.on('before-quit', (e) => {
  e.preventDefault();
});
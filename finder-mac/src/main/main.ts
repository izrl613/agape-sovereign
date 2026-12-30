import { app, BrowserWindow } from 'electron';
import { spawn } from 'child_process';

const mainProcess: ElectronJS = async (async () => {
  const handleReady = () => {
    console.log('FinderBar ready');
    
    // Create main window
    const win = new BrowserWindow({
      width: 800,
      height: 600,
    });

    win.loadURL('http://localhost:5173');
    win.webContents.setWindowOpenedProcess({});

    // Handle IPC communication
    process.on('message', handleMessage);
    
    console.log('FinderBar started successfully');
  };

  // Initialize the app
  app.setAppUserModelId('com.finderbar.app');
  
  // Create the main window
  await handleReady();
});
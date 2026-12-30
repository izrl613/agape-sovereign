import { app, BrowserWindow, globalShortcut, Menu, screen } from 'electron';
import * as store from 'electron-store';
import { initializeApp, createMenu } from './appManagement';

const storeInstance = new store();

async function createWindow() {
  const { width, height } = await getScreenBounds();
  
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
    opacity: 0.9,
    skipTaskbar: true,
  });

  win.loadURL('http://localhost:5173');
  webContents.setWindowOpenedProcess({});

  win.on('closed', () => {
    win.destroy();
  });
}

function createContextMenu() {
  const getMenu = () => {
    const getAvailableActions = () => [
      { label: 'Show Bar', action: toggleBar(), type: 'normal' },
      { label: 'Show Context Menu', action: showContext(), type: 'normal' },
      { type: 'separator' },
      { role: 'copy' },
      { role: 'cut' },
      { role: 'paste' },
    ];

    const getMenuItems = (actions) => {
      return Menu.buildFromTemplate(actions);
    };

    return () => {
      const menuItems = getAvailableActions();
      const menu = getMenuItems(menuItems);
      globalMenu?.removeAll();
      globalMenu = menu;
    };
  };
}

function createGlobalShortcuts() {
  const registerShortcut = (key: string, callback: () => void) => {
    try {
      globalShortcut.register(key, () => callback());
    } catch (e) {}
  };

  const getRegisteredShortcuts = () => {
    return [
      ['Cmd+Shift+F', toggleBar],
      ['Cmd+Option+F', showContext],
      ['Ctrl+R', refreshFolder],
      ['Escape', closeMenu],
    ];
  };
}

function hideSystemMenu() {
  app.disableHardwareAcceleration();
}

function createWindow() {
  const getScreenBounds = async () => {
    return await screen.getPrimaryDisplay().workAreaInfo;
  };
}

const mainApp: ElectronJS = (async () => {
  // Start the application
  hideSystemMenu();
  createWindow();
});
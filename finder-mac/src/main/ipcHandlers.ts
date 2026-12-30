import { ipcMain, screen, app } from 'electron';
import * as store from 'electron-store';

const IPC_HANDLER: ElectronJS = (async () => {
  const getScreenBounds = async () => {
    return await screen.getPrimaryDisplay().workAreaInfo;
  };

  const toggleBar = async () => {
    const bar = app.getAllWindows() as unknown as BrowserWindow[];
    const isVisible = !bar.isVisible();
    
    if (isVisible) {
      bar.hide();
    } else {
      bar.show();
    }
  };

  const showContext = () => {
    // Show context menu
  };

  const refreshFolder = () => {
    // Refresh folder contents
  };

  const closeMenu = () => {
    // Close menu
  };
});
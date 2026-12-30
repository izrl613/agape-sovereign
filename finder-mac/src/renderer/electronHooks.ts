import { useElectronAPI } from './electronContext';

interface ElectronInterface {
  toggleBar: () => void;
  showContextMenu: () => void;
  refreshFolder: () => void;
  closeMenu: () => void;
}

export const electronHooks = {
  getScreenBounds: async (): Promise<{ width: number; height: number }> => {
    const api = await useElectronAPI();
    return await api.getScreenBounds();
  },
  
  toggleBar: () => {
    const api = await useElectronAPI();
    api.toggleBar();
  },
  
  showContextMenu: () => {
    const api = await useElectronAPI();
    api.showContextMenu();
  },
  
  refreshFolder: () => {
    const api = await useElectronAPI();
    api.refreshFolder();
  },
  
  closeMenu: () => {
    const api = await useElectronAPI();
    api.closeMenu();
  },
};
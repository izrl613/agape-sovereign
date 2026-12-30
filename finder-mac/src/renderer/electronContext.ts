import { createContext, useContext } from 'react';
import type { ElectronJS } from './electron-env.d';

export const useElectronAPI = async (): Promise<ElectronJS> => {
  const api: ElectronJS = {} as unknown as ElectronJS;
  
  // Initialize the electron API context
  await api.init();
  
  return api;
};

export const electronContext = createContext<React.ContextType<typeof useElectronAPI>>({});
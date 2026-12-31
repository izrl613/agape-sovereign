/// <reference types="electron" />
declare module 'electron' {
  export interface WindowAPI {
    toggleBar: () => void;
    showContextMenu: () => void;
    refreshFolder: () => void;
    closeMenu: () => void;
  }
}
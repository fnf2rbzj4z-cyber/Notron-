const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexBrowser', {
  getState: () => ipcRenderer.invoke('browser:get-state'),
  newTab: (address) => ipcRenderer.invoke('browser:new-tab', address),
  selectTab: (id) => ipcRenderer.invoke('browser:select-tab', id),
  closeTab: (id) => ipcRenderer.invoke('browser:close-tab', id),
  navigate: (address) => ipcRenderer.invoke('browser:navigate', address),
  back: () => ipcRenderer.invoke('browser:back'),
  forward: () => ipcRenderer.invoke('browser:forward'),
  reload: () => ipcRenderer.invoke('browser:reload'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('browser:state', listener);
    return () => ipcRenderer.removeListener('browser:state', listener);
  },
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('updater:status', listener);
    return () => ipcRenderer.removeListener('updater:status', listener);
  }
});

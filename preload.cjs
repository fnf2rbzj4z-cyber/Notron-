const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexBrowser', {
  getState: () => ipcRenderer.invoke('browser:get-state'),
  newTab: (address) => ipcRenderer.invoke('browser:new-tab', address),
  newPrivateTab: () => ipcRenderer.invoke('browser:new-private-tab'),
  selectTab: (id) => ipcRenderer.invoke('browser:select-tab', id),
  closeTab: (id) => ipcRenderer.invoke('browser:close-tab', id),
  openMenu: () => ipcRenderer.invoke('browser:open-menu'),
  closeMenu: () => ipcRenderer.invoke('browser:close-menu'),
  navigate: (address) => ipcRenderer.invoke('browser:navigate', address),
  back: () => ipcRenderer.invoke('browser:back'),
  forward: () => ipcRenderer.invoke('browser:forward'),
  reload: () => ipcRenderer.invoke('browser:reload'),
  getHistory: () => ipcRenderer.invoke('browser:get-history'),
  deleteHistoryDate: (dateKey) => ipcRenderer.invoke('browser:delete-history-date', dateKey),
  getBookmarks: () => ipcRenderer.invoke('browser:get-bookmarks'),
  saveBookmarks: (bookmarks) => ipcRenderer.invoke('browser:save-bookmarks', bookmarks),
  clearSiteData: () => ipcRenderer.invoke('browser:clear-site-data'),
  getZoom: () => ipcRenderer.invoke('browser:get-zoom'),
  adjustZoom: (action) => ipcRenderer.invoke('browser:adjust-zoom', action),
  toggleFullscreen: () => ipcRenderer.invoke('browser:toggle-fullscreen'),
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

const { app, BrowserWindow, WebContentsView, ipcMain, session } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');

const CHROME_HEIGHT = 124;
const UPDATE_NOTICE_HEIGHT = 34;
const DEFAULT_URL = 'https://www.google.com';

let mainWindow;
let activeTabId = null;
let nextTabId = 1;
let updateNoticeVisible = false;
let updateDownloaded = false;
const tabs = new Map();

function sendUpdateStatus(status) {
  updateNoticeVisible = status === 'available' || status === 'downloaded';
  updateBrowserBounds();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', status);
  }
}

function isWebUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeAddress(input) {
  const value = input.trim();
  if (!value) return DEFAULT_URL;

  if (/^https?:\/\//i.test(value)) {
    return isWebUrl(value) ? value : null;
  }

  if (/^[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:[/?#]\S*)?$|^localhost(?::\d+)?(?:[/?#]\S*)?$/i.test(value)) {
    return `https://${value}`;
  }

  return `https://www.google.com/search?q=${encodeURIComponent(value)}`;
}

function getTab(id) {
  return tabs.get(Number(id));
}

function getPublicState() {
  return {
    activeTabId,
    tabs: [...tabs.values()].map(({ id, view, error, favicon }) => ({
      id,
      url: view.webContents.getURL() || DEFAULT_URL,
      title: view.webContents.getTitle() || 'Nouvel onglet',
      favicon,
      loading: view.webContents.isLoading(),
      canGoBack: view.webContents.canGoBack(),
      canGoForward: view.webContents.canGoForward(),
      error
    }))
  };
}

function sendState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('browser:state', getPublicState());
  }
}

function setActiveTab(id) {
  const tab = getTab(id);
  if (!tab || !mainWindow) return;

  if (activeTabId === tab.id) {
    updateBrowserBounds();
    sendState();
    return;
  }

  const previous = getTab(activeTabId);
  if (previous && previous !== tab) {
    mainWindow.contentView.removeChildView(previous.view);
  }

  activeTabId = tab.id;
  mainWindow.contentView.addChildView(tab.view);
  updateBrowserBounds();
  sendState();
}

function updateBrowserBounds() {
  if (!mainWindow) return;
  const tab = getTab(activeTabId);
  if (!tab) return;
  const [width, height] = mainWindow.getContentSize();
  const chromeHeight = CHROME_HEIGHT + (updateNoticeVisible ? UPDATE_NOTICE_HEIGHT : 0);
  tab.view.setBounds({
    x: 0,
    y: chromeHeight,
    width,
    height: Math.max(0, height - chromeHeight)
  });
}

function navigateTab(tab, address) {
  const url = normalizeAddress(address);
  if (!url) {
    tab.error = 'Adresse invalide. Les sites doivent utiliser HTTP ou HTTPS.';
    sendState();
    return;
  }
  tab.error = null;
  tab.view.webContents.loadURL(url).catch((error) => {
    if (tab.view.webContents.isDestroyed()) return;
    tab.error = `Impossible d’ouvrir cette page : ${error.message}`;
    sendState();
  });
  sendState();
}

function createTab(address = DEFAULT_URL) {
  const id = nextTabId++;
  const view = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true
    }
  });
  const tab = { id, view, error: null, favicon: null };
  tabs.set(id, tab);

  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) createTab(url);
    return { action: 'deny' };
  });
  view.webContents.on('will-navigate', (event, url) => {
    if (!isWebUrl(url)) event.preventDefault();
  });

  view.webContents.on('did-start-loading', () => {
    tab.favicon = null;
    sendState();
  });
  view.webContents.on('page-favicon-updated', (_event, favicons) => {
    tab.favicon = Array.isArray(favicons)
      ? favicons.find((favicon) => (
        typeof favicon === 'string'
        && (/^https?:\/\//i.test(favicon) || /^data:image\//i.test(favicon))
      )) || null
      : null;
    sendState();
  });
  for (const event of ['did-navigate', 'did-navigate-in-page', 'did-stop-loading', 'page-title-updated']) {
    view.webContents.on(event, sendState);
  }
  view.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      tab.error = `Impossible de charger la page : ${description} (${url})`;
      sendState();
    }
  });
  view.webContents.on('render-process-gone', () => {
    tab.error = 'Cette page ne répond plus. Rechargez-la pour réessayer.';
    sendState();
  });

  setActiveTab(id);
  navigateTab(tab, address);
  return id;
}

function closeTab(id) {
  const tab = getTab(id);
  if (!tab) return;

  const tabIds = [...tabs.keys()];
  const closingIndex = tabIds.indexOf(tab.id);
  if (tabs.size === 1) {
    createTab(DEFAULT_URL);
  }

  if (activeTabId === tab.id && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.contentView.removeChildView(tab.view);
  }
  tabs.delete(tab.id);
  tab.view.webContents.close();

  if (activeTabId === tab.id) {
    const remaining = [...tabs.keys()];
    const nextId = remaining[Math.max(0, closingIndex - 1)] || remaining[0];
    setActiveTab(nextId);
  }
  sendState();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    title: 'Nortbear',
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('resize', updateBrowserBounds);
  mainWindow.webContents.on('did-finish-load', () => {
    if (tabs.size === 0) createTab(DEFAULT_URL);
    if (app.isPackaged) {
      autoUpdater.checkForUpdates().catch((error) => {
        console.error('Impossible de vérifier les mises à jour :', error);
      });
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    tabs.clear();
    activeTabId = null;
  });
}

ipcMain.handle('browser:get-state', () => getPublicState());
ipcMain.handle('browser:new-tab', (_event, address) => createTab(address || DEFAULT_URL));
ipcMain.handle('browser:select-tab', (_event, id) => setActiveTab(id));
ipcMain.handle('browser:close-tab', (_event, id) => closeTab(id));
ipcMain.handle('browser:navigate', (_event, address) => {
  const tab = getTab(activeTabId);
  if (tab) navigateTab(tab, String(address || ''));
});
ipcMain.handle('browser:back', () => {
  const tab = getTab(activeTabId);
  if (tab && tab.view.webContents.canGoBack()) tab.view.webContents.goBack();
});
ipcMain.handle('browser:forward', () => {
  const tab = getTab(activeTabId);
  if (tab && tab.view.webContents.canGoForward()) tab.view.webContents.goForward();
});
ipcMain.handle('browser:reload', () => {
  const tab = getTab(activeTabId);
  if (tab) tab.view.webContents.reload();
});
ipcMain.handle('updater:install', () => {
  if (updateDownloaded) autoUpdater.quitAndInstall();
});

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  if (app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-available', () => sendUpdateStatus('available'));
    autoUpdater.on('update-not-available', () => sendUpdateStatus(null));
    autoUpdater.on('update-downloaded', () => {
      updateDownloaded = true;
      sendUpdateStatus('downloaded');
    });
    autoUpdater.on('error', (error) => {
      console.error('Erreur du système de mise à jour :', error);
    });
  }
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

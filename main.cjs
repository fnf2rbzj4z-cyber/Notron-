const {
  app,
  BrowserWindow,
  WebContentsView,
  dialog,
  ipcMain,
  screen,
  session
} = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const CHROME_HEIGHT = 124;
const UPDATE_NOTICE_HEIGHT = 34;
const NEW_TAB_URL = 'norton://newtab';
const DEFAULT_URL = NEW_TAB_URL;
const PRIVATE_PARTITION = 'norton-private';
const MAX_HISTORY_ENTRIES = 5000;
const ZOOM_FACTORS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const HISTORY_SESSION_ID = `${process.pid}-${Date.now()}`;

let mainWindow;
let menuWindow;
let activeTabId = null;
let nextTabId = 1;
let updateNoticeVisible = false;
let updateDownloaded = false;
let isConfirmingSiteData = false;
let historyEntries = [];
let historyStorageError = null;
let bookmarkEntries = [];
let bookmarkStorageError = null;
let bookmarkFileExists = false;
const tabs = new Map();

function getHistoryPath() {
  return path.join(app.getPath('userData'), 'history.json');
}

function getBookmarksPath() {
  return path.join(app.getPath('userData'), 'bookmarks.json');
}

function getLocalDateKey(timestamp) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function loadHistory() {
  try {
    const saved = JSON.parse(fs.readFileSync(getHistoryPath(), 'utf8'));
    if (!Array.isArray(saved)) throw new Error('Le fichier d’historique doit contenir une liste.');
    return saved.filter((entry) => (
      entry
      && isWebUrl(entry.url)
      && typeof entry.title === 'string'
      && Number.isFinite(entry.visitedAt)
      && Number.isFinite(entry.tabId)
    ));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    historyStorageError = `Impossible de lire l’historique : ${error.message}`;
    console.error(historyStorageError);
    return [];
  }
}

function saveHistory() {
  try {
    const historyPath = getHistoryPath();
    fs.mkdirSync(path.dirname(historyPath), { recursive: true });
    const temporaryPath = `${historyPath}.tmp`;
    fs.writeFileSync(temporaryPath, JSON.stringify(historyEntries), 'utf8');
    fs.renameSync(temporaryPath, historyPath);
    historyStorageError = null;
  } catch (error) {
    historyStorageError = `Impossible d’enregistrer l’historique : ${error.message}`;
    console.error(historyStorageError);
  }
}

function loadBookmarks() {
  try {
    const saved = JSON.parse(fs.readFileSync(getBookmarksPath(), 'utf8'));
    if (!Array.isArray(saved)) throw new Error('Le fichier de favoris doit contenir une liste.');
    bookmarkFileExists = true;
    return saved.filter((item) => (
      item && typeof item.url === 'string' && typeof item.title === 'string'
    ));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    bookmarkFileExists = true;
    bookmarkStorageError = `Impossible de lire les favoris : ${error.message}`;
    console.error(bookmarkStorageError);
    return [];
  }
}

function saveBookmarks(nextBookmarks) {
  try {
    const bookmarksPath = getBookmarksPath();
    fs.mkdirSync(path.dirname(bookmarksPath), { recursive: true });
    const temporaryPath = `${bookmarksPath}.tmp`;
    fs.writeFileSync(temporaryPath, JSON.stringify(nextBookmarks), 'utf8');
    fs.renameSync(temporaryPath, bookmarksPath);
    bookmarkEntries = nextBookmarks;
    bookmarkFileExists = true;
    bookmarkStorageError = null;
  } catch (error) {
    bookmarkStorageError = `Impossible d’enregistrer les favoris : ${error.message}`;
    console.error(bookmarkStorageError);
  }
  return { items: bookmarkEntries, error: bookmarkStorageError };
}

function addHistoryEntry(tab, url) {
  if (tab.isPrivate || !isWebUrl(url)) return;

  const visitedAt = Date.now();
  const duplicate = historyEntries.some((entry) => (
    entry.sessionId === HISTORY_SESSION_ID
    && entry.tabId === tab.id
    && entry.url === url
    && visitedAt - entry.visitedAt < 1500
  ));
  if (duplicate) return;

  historyEntries.unshift({
    sessionId: HISTORY_SESSION_ID,
    tabId: tab.id,
    url,
    title: tab.view.webContents.getTitle() || url,
    visitedAt
  });
  historyEntries.length = Math.min(historyEntries.length, MAX_HISTORY_ENTRIES);
  saveHistory();
}

function updateHistoryTitle(tab) {
  if (tab.isPrivate) return;

  const url = tab.view.webContents.getURL();
  const entry = historyEntries.find((item) => (
    item.sessionId === HISTORY_SESSION_ID && item.tabId === tab.id && item.url === url
  ));
  const title = tab.view.webContents.getTitle();
  if (entry && title && entry.title !== title) {
    entry.title = title;
    saveHistory();
  }
}

function getHistoryState() {
  return {
    items: historyEntries.map(({ tabId, sessionId, ...entry }) => ({
      ...entry,
      dateKey: getLocalDateKey(entry.visitedAt)
    })),
    error: historyStorageError
  };
}

function deleteHistoryDate(dateKey) {
  const parsedDate = typeof dateKey === 'string' ? new Date(`${dateKey}T12:00:00`) : null;
  if (
    typeof dateKey !== 'string'
    || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)
    || !Number.isFinite(parsedDate.getTime())
    || getLocalDateKey(parsedDate.getTime()) !== dateKey
  ) {
    throw new Error('La date d’historique est invalide.');
  }

  const oldLength = historyEntries.length;
  historyEntries = historyEntries.filter((entry) => getLocalDateKey(entry.visitedAt) !== dateKey);
  const deleted = oldLength - historyEntries.length;
  if (deleted > 0) saveHistory();
  return { deleted, ...getHistoryState() };
}

async function clearSiteData() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;

  isConfirmingSiteData = true;
  let choice;
  try {
    choice = await dialog.showMessageBox(menuWindow || mainWindow, {
      type: 'warning',
      title: 'Effacer les données des sites',
      message: 'Effacer les cookies, le cache et les données locales des sites ?',
      detail: 'Cela peut vous déconnecter de vos comptes. L’historique reste disponible dans le menu.',
      buttons: ['Annuler', 'Effacer'],
      defaultId: 0,
      cancelId: 0
    });
  } finally {
    isConfirmingSiteData = false;
  }
  if (choice.response !== 1) return false;

  const options = { storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] };
  await session.defaultSession.clearStorageData(options);
  await session.defaultSession.clearCache();
  const privateSession = session.fromPartition(PRIVATE_PARTITION);
  await privateSession.clearStorageData(options);
  await privateSession.clearCache();
  return true;
}

function openMenuWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (menuWindow && !menuWindow.isDestroyed()) {
    menuWindow.close();
    return;
  }

  const display = screen.getDisplayMatching(mainWindow.getBounds());
  const workArea = display.workArea;
  const width = Math.min(360, workArea.width);
  const height = Math.min(640, workArea.height);
  const mainBounds = mainWindow.getBounds();
  const x = Math.max(workArea.x, Math.min(
    mainBounds.x + mainBounds.width - width - 8,
    workArea.x + workArea.width - width
  ));
  const y = Math.max(workArea.y, Math.min(
    mainBounds.y + 72,
    workArea.y + workArea.height - height
  ));

  menuWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    parent: mainWindow,
    frame: false,
    resizable: false,
    movable: false,
    show: false,
    skipTaskbar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  menuWindow.loadFile(path.join(__dirname, 'menu.html')).catch((error) => {
    console.error('Impossible d’ouvrir le menu de Norton :', error);
    if (menuWindow && !menuWindow.isDestroyed()) menuWindow.close();
  });
  menuWindow.once('ready-to-show', () => {
    if (menuWindow && !menuWindow.isDestroyed()) menuWindow.show();
  });
  menuWindow.on('blur', () => {
    const currentMenuWindow = menuWindow;
    setTimeout(() => {
      if (
        currentMenuWindow
        && !currentMenuWindow.isDestroyed()
        && !isConfirmingSiteData
        && BrowserWindow.getFocusedWindow() !== currentMenuWindow
      ) {
        currentMenuWindow.close();
      }
    }, 100);
  });
  menuWindow.on('closed', () => {
    menuWindow = null;
  });
}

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
  if (value.toLowerCase() === NEW_TAB_URL) return NEW_TAB_URL;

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
    tabs: [...tabs.values()].map(({ id, view, error, favicon, isPrivate, isNewTab }) => ({
      id,
      url: isNewTab ? '' : (view.webContents.getURL() || DEFAULT_URL),
      title: view.webContents.getTitle() || 'Nouvel onglet',
      favicon,
      isPrivate,
      isNewTab,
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
  if (String(address || '').trim().toLowerCase() === NEW_TAB_URL) {
    tab.error = null;
    tab.isNewTab = true;
    tab.favicon = pathToFileURL(path.join(__dirname, 'assets', 'nex-logo.png')).toString();
    tab.view.webContents.loadFile(path.join(__dirname, 'new-tab.html')).catch((error) => {
      tab.error = `Impossible d’ouvrir le nouvel onglet : ${error.message}`;
      sendState();
    });
    sendState();
    return;
  }

  tab.isNewTab = false;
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

function createTab(address = DEFAULT_URL, isPrivate = false) {
  const id = nextTabId++;
  const view = new WebContentsView({
    webPreferences: {
      session: isPrivate ? session.fromPartition(PRIVATE_PARTITION) : session.defaultSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true
    }
  });
  const tab = {
    id,
    view,
    error: null,
    favicon: null,
    isPrivate,
    isNewTab: String(address || '').trim().toLowerCase() === NEW_TAB_URL
  };
  tabs.set(id, tab);

  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) createTab(url, tab.isPrivate);
    return { action: 'deny' };
  });
  view.webContents.on('will-navigate', (event, url) => {
    if (!isWebUrl(url) && !url.startsWith('file://')) event.preventDefault();
  });

  view.webContents.on('did-start-loading', () => {
    tab.favicon = tab.isNewTab
      ? pathToFileURL(path.join(__dirname, 'assets', 'nex-logo.png')).toString()
      : null;
    sendState();
  });
  view.webContents.on('page-favicon-updated', (_event, favicons) => {
    if (tab.isNewTab) return;
    tab.favicon = Array.isArray(favicons)
      ? favicons.find((favicon) => (
        typeof favicon === 'string'
        && (/^https?:\/\//i.test(favicon) || /^data:image\//i.test(favicon))
      )) || null
      : null;
    sendState();
  });
  view.webContents.on('did-navigate', (_event, url) => {
    tab.isNewTab = url.startsWith('file://') && url.endsWith('/new-tab.html');
    if (tab.isNewTab) {
      tab.favicon = pathToFileURL(path.join(__dirname, 'assets', 'nex-logo.png')).toString();
    } else {
      tab.favicon = null;
    }
    addHistoryEntry(tab, url);
    sendState();
  });
  view.webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (isMainFrame) addHistoryEntry(tab, url);
    sendState();
  });
  view.webContents.on('did-stop-loading', sendState);
  view.webContents.on('page-title-updated', () => {
    updateHistoryTitle(tab);
    sendState();
  });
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

  if (tab.isPrivate && ![...tabs.values()].some((candidate) => candidate.isPrivate)) {
    const privateSession = session.fromPartition(PRIVATE_PARTITION);
    Promise.all([privateSession.clearStorageData(), privateSession.clearCache()])
      .catch((error) => console.error('Impossible d’effacer les données privées :', error));
  }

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
    title: 'Norton',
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
    if (menuWindow && !menuWindow.isDestroyed()) menuWindow.close();
    mainWindow = null;
    tabs.clear();
    activeTabId = null;
  });
}

ipcMain.handle('browser:get-state', () => getPublicState());
ipcMain.handle('browser:new-tab', (_event, address) => createTab(address || DEFAULT_URL));
ipcMain.handle('browser:new-private-tab', () => createTab(DEFAULT_URL, true));
ipcMain.handle('browser:select-tab', (_event, id) => setActiveTab(id));
ipcMain.handle('browser:close-tab', (_event, id) => closeTab(id));
ipcMain.handle('browser:open-menu', () => openMenuWindow());
ipcMain.handle('browser:close-menu', () => {
  if (menuWindow && !menuWindow.isDestroyed()) menuWindow.close();
});
ipcMain.handle('browser:get-history', () => getHistoryState());
ipcMain.handle('browser:delete-history-date', (_event, dateKey) => deleteHistoryDate(dateKey));
ipcMain.handle('browser:clear-site-data', () => clearSiteData());
ipcMain.handle('browser:get-bookmarks', () => ({
  items: bookmarkEntries,
  error: bookmarkStorageError,
  needsMigration: !bookmarkFileExists
}));
ipcMain.handle('browser:save-bookmarks', (_event, nextBookmarks) => {
  if (
    !Array.isArray(nextBookmarks)
    || nextBookmarks.some((item) => (
      !item || typeof item.url !== 'string' || typeof item.title !== 'string'
    ))
  ) {
    throw new Error('La liste de favoris est invalide.');
  }
  return saveBookmarks(nextBookmarks);
});
ipcMain.handle('browser:get-zoom', () => {
  const tab = getTab(activeTabId);
  return tab ? tab.view.webContents.getZoomFactor() : 1;
});
ipcMain.handle('browser:adjust-zoom', (_event, action) => {
  const tab = getTab(activeTabId);
  if (!tab) return 1;
  if (!['in', 'out', 'reset'].includes(action)) throw new Error('Action de zoom invalide.');

  const current = tab.view.webContents.getZoomFactor();
  const closestIndex = ZOOM_FACTORS.reduce((bestIndex, factor, index) => (
    Math.abs(factor - current) < Math.abs(ZOOM_FACTORS[bestIndex] - current) ? index : bestIndex
  ), 0);
  const nextIndex = action === 'reset'
    ? ZOOM_FACTORS.indexOf(1)
    : Math.max(0, Math.min(
      ZOOM_FACTORS.length - 1,
      closestIndex + (action === 'in' ? 1 : -1)
    ));
  const nextFactor = ZOOM_FACTORS[nextIndex];
  tab.view.webContents.setZoomFactor(nextFactor);
  return nextFactor;
});
ipcMain.handle('browser:toggle-fullscreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
  return mainWindow.isFullScreen();
});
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
  historyEntries = loadHistory();
  bookmarkEntries = loadBookmarks();
  const denyPermissionRequest = (_webContents, _permission, callback) => callback(false);
  session.defaultSession.setPermissionRequestHandler(denyPermissionRequest);
  session.fromPartition(PRIVATE_PARTITION).setPermissionRequestHandler(denyPermissionRequest);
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

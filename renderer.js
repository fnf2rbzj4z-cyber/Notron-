const tabsElement = document.querySelector('#tabs');
const addressInput = document.querySelector('#address');
const addressForm = document.querySelector('#address-form');
const backButton = document.querySelector('#back');
const forwardButton = document.querySelector('#forward');
const bookmarkButton = document.querySelector('#bookmark');
const bookmarksElement = document.querySelector('#bookmarks');
const statusElement = document.querySelector('#status');
const browserShell = document.querySelector('.browser-shell');
const updateNotice = document.querySelector('#update-notice');
const updateMessage = document.querySelector('#update-message');
const updateInstallButton = document.querySelector('#update-install');

let browserState = { activeTabId: null, tabs: [] };
let bookmarks = [];
let noticeMessage = '';

function loadLegacyBookmarks() {
  try {
    const saved = JSON.parse(localStorage.getItem('nex-browser-bookmarks') || '[]');
    return Array.isArray(saved)
      ? saved.filter((item) => item && typeof item.url === 'string' && typeof item.title === 'string')
      : [];
  } catch (error) {
    noticeMessage = `Les anciens favoris sont illisibles : ${error.message}`;
    return null;
  }
}

async function saveBookmarks(nextBookmarks) {
  try {
    const result = await window.nexBrowser.saveBookmarks(nextBookmarks);
    bookmarks = result.items;
    noticeMessage = result.error || '';
    if (!result.error) localStorage.removeItem('nex-browser-bookmarks');
    renderBookmarks();
    renderTabs();
    return !result.error;
  } catch (error) {
    noticeMessage = `Impossible d’enregistrer les favoris : ${error.message}`;
    renderTabs();
    return false;
  }
}

async function initializeBookmarks() {
  try {
    const result = await window.nexBrowser.getBookmarks();
    bookmarks = result.items;
    noticeMessage = result.error || '';
    if (result.needsMigration) {
      const legacyBookmarks = loadLegacyBookmarks();
      if (!legacyBookmarks) {
        renderBookmarks();
        renderTabs();
        return;
      }
      if (legacyBookmarks.length > 0) {
        await saveBookmarks(legacyBookmarks);
      } else {
        localStorage.removeItem('nex-browser-bookmarks');
      }
    }
    renderBookmarks();
    renderTabs();
  } catch (error) {
    noticeMessage = `Impossible de charger les favoris : ${error.message}`;
    renderTabs();
  }
}

function getActiveTab() {
  return browserState.tabs.find((tab) => tab.id === browserState.activeTabId);
}

function renderTabs() {
  tabsElement.replaceChildren();
  for (const tab of browserState.tabs) {
    const item = document.createElement('div');
    item.className = `tab${tab.id === browserState.activeTabId ? ' active' : ''}`;
    item.setAttribute('role', 'tab');
    item.setAttribute('aria-selected', String(tab.id === browserState.activeTabId));
    item.title = `${tab.isPrivate ? 'Navigation privée · ' : ''}${tab.url}`;
    item.dataset.tabId = String(tab.id);

    const indicator = document.createElement('span');
    indicator.className = `tab-indicator${tab.loading ? ' loading' : ''}`;
    indicator.setAttribute('aria-hidden', 'true');
    if (tab.favicon) {
      indicator.classList.add('has-favicon');
      const favicon = document.createElement('img');
      favicon.src = tab.favicon;
      favicon.alt = '';
      indicator.append(favicon);
    } else {
      indicator.textContent = 'N';
    }

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = `${tab.isPrivate ? 'Privé · ' : ''}${tab.title}`;

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.type = 'button';
    close.setAttribute('aria-label', `Fermer ${tab.title}`);
    close.title = 'Fermer l’onglet';
    close.textContent = '×';
    close.dataset.closeTab = String(tab.id);

    item.append(indicator, title, close);
    item.addEventListener('click', () => window.nexBrowser.selectTab(tab.id));
    tabsElement.append(item);
  }

  const active = getActiveTab();
  if (active) {
    if (document.activeElement !== addressInput) {
      addressInput.value = active.isNewTab ? '' : active.url;
      addressInput.placeholder = active.isNewTab
        ? 'Rechercher sur le Web ou saisir une adresse'
        : 'Rechercher sur Google ou saisir une adresse';
    }
    backButton.disabled = !active.canGoBack;
    forwardButton.disabled = !active.canGoForward;
    bookmarkButton.classList.toggle('saved', bookmarks.some((item) => item.url === active.url));
    bookmarkButton.setAttribute(
      'aria-label',
      bookmarks.some((item) => item.url === active.url) ? 'Retirer des favoris' : 'Ajouter aux favoris'
    );
    bookmarkButton.title = bookmarks.some((item) => item.url === active.url)
      ? 'Retirer des favoris'
      : 'Ajouter aux favoris';
    statusElement.textContent = active.error || noticeMessage;
  }
}

function renderBookmarks() {
  bookmarksElement.replaceChildren();
  for (const bookmark of bookmarks) {
    const button = document.createElement('button');
    button.className = 'bookmark-link';
    button.type = 'button';
    button.textContent = bookmark.title;
    button.title = bookmark.url;
    button.addEventListener('click', () => window.nexBrowser.navigate(bookmark.url));
    bookmarksElement.append(button);
  }
  if (bookmarks.length === 0) {
    const hint = document.createElement('span');
    hint.className = 'bookmark-hint';
    hint.textContent = 'Vos favoris apparaîtront ici';
    bookmarksElement.append(hint);
  }
}

function renderUpdateStatus(status) {
  const isAvailable = status === 'available' || status === 'downloaded';
  browserShell.classList.toggle('has-update', isAvailable);
  updateNotice.hidden = !isAvailable;
  if (!isAvailable) return;

  const isDownloaded = status === 'downloaded';
  updateMessage.textContent = isDownloaded ? 'Mise à jour prête' : 'Mise à jour disponible';
  updateInstallButton.hidden = !isDownloaded;
}

function addOrRemoveBookmark() {
  const active = getActiveTab();
  if (!active) return;
  const nextBookmarks = [...bookmarks];
  const existingIndex = nextBookmarks.findIndex((item) => item.url === active.url);
  if (existingIndex >= 0) {
    nextBookmarks.splice(existingIndex, 1);
  } else {
    nextBookmarks.push({ title: active.title, url: active.url });
  }
  saveBookmarks(nextBookmarks);
}

tabsElement.addEventListener('click', (event) => {
  const closeButton = event.target.closest('[data-close-tab]');
  if (closeButton) {
    event.stopPropagation();
    window.nexBrowser.closeTab(Number(closeButton.dataset.closeTab));
  }
});

addressForm.addEventListener('submit', (event) => {
  event.preventDefault();
  window.nexBrowser.navigate(addressInput.value);
  addressInput.blur();
});

document.querySelector('#new-tab').addEventListener('click', () => window.nexBrowser.newTab());
document.querySelector('#back').addEventListener('click', () => window.nexBrowser.back());
document.querySelector('#forward').addEventListener('click', () => window.nexBrowser.forward());
document.querySelector('#reload').addEventListener('click', () => window.nexBrowser.reload());
bookmarkButton.addEventListener('click', addOrRemoveBookmark);
updateInstallButton.addEventListener('click', () => window.nexBrowser.installUpdate());
document.querySelector('#menu').addEventListener('click', () => window.nexBrowser.openMenu());

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey && event.key.toLowerCase() === 't') {
    event.preventDefault();
    window.nexBrowser.newTab();
  } else if (event.ctrlKey && event.key.toLowerCase() === 'w') {
    event.preventDefault();
    if (browserState.activeTabId !== null) window.nexBrowser.closeTab(browserState.activeTabId);
  } else if (event.ctrlKey && event.key.toLowerCase() === 'l') {
    event.preventDefault();
    addressInput.focus();
    addressInput.select();
  } else if (event.ctrlKey && event.key.toLowerCase() === 'r') {
    event.preventDefault();
    window.nexBrowser.reload();
  } else if (event.altKey && event.key === 'ArrowLeft') {
    window.nexBrowser.back();
  } else if (event.altKey && event.key === 'ArrowRight') {
    window.nexBrowser.forward();
  }
});

window.nexBrowser.onState((state) => {
  browserState = state;
  renderTabs();
});
window.nexBrowser.onUpdateStatus(renderUpdateStatus);
window.nexBrowser.getState().then((state) => {
  browserState = state;
  renderTabs();
});
initializeBookmarks();

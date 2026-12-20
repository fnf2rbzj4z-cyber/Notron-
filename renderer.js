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
let bookmarks = loadBookmarks();
let noticeMessage = '';

function loadBookmarks() {
  try {
    const saved = JSON.parse(localStorage.getItem('nex-browser-bookmarks') || '[]');
    return Array.isArray(saved)
      ? saved.filter((item) => item && typeof item.url === 'string' && typeof item.title === 'string')
      : [];
  } catch {
    noticeMessage = 'Les favoris enregistrés sont illisibles; ils seront recréés à mesure de vos ajouts.';
    return [];
  }
}

function saveBookmarks(nextBookmarks) {
  try {
    localStorage.setItem('nex-browser-bookmarks', JSON.stringify(nextBookmarks));
  } catch (error) {
    noticeMessage = `Impossible d’enregistrer les favoris : ${error.message}`;
    renderTabs();
    return;
  }
  bookmarks = nextBookmarks;
  renderBookmarks();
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
    item.title = tab.url;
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
    title.textContent = tab.title;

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
    if (document.activeElement !== addressInput) addressInput.value = active.url;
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
  renderTabs();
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
document.querySelector('#menu').addEventListener('click', () => {
  statusElement.textContent = 'Nortbear · Version 0.1.0 · Propulsé par Chromium';
});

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
renderBookmarks();

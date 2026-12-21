const menuHome = document.querySelector('#menu-home');
const historyView = document.querySelector('#history-view');
const historyList = document.querySelector('#history-list');
const historyMessage = document.querySelector('#history-message');
const menuMessage = document.querySelector('#menu-message');
const menuTitle = document.querySelector('#menu-title');
const backButton = document.querySelector('#menu-back');
const zoomValue = document.querySelector('#zoom-value');
const zoomOutButton = document.querySelector('#zoom-out');
const zoomInButton = document.querySelector('#zoom-in');

function showError(target, error) {
  target.textContent = error instanceof Error ? error.message : String(error);
}

function showHome() {
  menuHome.hidden = false;
  historyView.hidden = true;
  backButton.hidden = true;
  menuTitle.textContent = 'Menu';
}

function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateLabel(dateKey) {
  const date = new Date(`${dateKey}T12:00:00`);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dateKey === getLocalDateKey(today)) return 'Aujourd’hui';
  if (dateKey === getLocalDateKey(yesterday)) return 'Hier';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full' }).format(date);
}

function renderHistory(items) {
  historyList.replaceChildren();
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.dateKey)) groups.set(item.dateKey, []);
    groups.get(item.dateKey).push(item);
  }

  if (groups.size === 0) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'Aucune page dans l’historique.';
    historyList.append(empty);
    return;
  }

  for (const [dateKey, entries] of groups) {
    const group = document.createElement('section');
    group.className = 'history-group';

    const heading = document.createElement('div');
    heading.className = 'history-group-heading';
    const dateHeading = document.createElement('h2');
    dateHeading.textContent = dateLabel(dateKey);
    const deleteButton = document.createElement('button');
    deleteButton.className = 'history-delete';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Effacer';
    deleteButton.dataset.deleteDate = dateKey;
    heading.append(dateHeading, deleteButton);
    group.append(heading);

    for (const entry of entries) {
      const row = document.createElement('button');
      row.className = 'history-entry';
      row.type = 'button';
      row.dataset.historyUrl = entry.url;

      const title = document.createElement('span');
      title.className = 'history-entry-title';
      title.textContent = entry.title || entry.url;
      const details = document.createElement('span');
      details.className = 'history-entry-details';
      const url = document.createElement('span');
      url.className = 'history-entry-url';
      url.textContent = entry.url;
      const time = document.createElement('span');
      time.textContent = new Date(entry.visitedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit'
      });
      details.append(url, time);
      row.append(title, details);
      group.append(row);
    }

    historyList.append(group);
  }
}

async function openHistory() {
  historyMessage.textContent = '';
  menuHome.hidden = true;
  historyView.hidden = false;
  backButton.hidden = false;
  menuTitle.textContent = 'Historique';

  try {
    const result = await window.nexBrowser.getHistory();
    renderHistory(result.items);
    historyMessage.textContent = result.error || '';
  } catch (error) {
    showError(historyMessage, error);
  }
}

async function refreshZoom() {
  try {
    const factor = await window.nexBrowser.getZoom();
    zoomValue.textContent = `${Math.round(factor * 100)}%`;
    zoomOutButton.disabled = factor <= 0.5;
    zoomInButton.disabled = factor >= 2;
  } catch (error) {
    showError(menuMessage, error);
  }
}

async function adjustZoom(action) {
  try {
    const factor = await window.nexBrowser.adjustZoom(action);
    zoomValue.textContent = `${Math.round(factor * 100)}%`;
    zoomOutButton.disabled = factor <= 0.5;
    zoomInButton.disabled = factor >= 2;
  } catch (error) {
    showError(menuMessage, error);
  }
}

document.querySelector('#menu-close').addEventListener('click', () => window.nexBrowser.closeMenu());
backButton.addEventListener('click', showHome);
document.querySelector('#history-open').addEventListener('click', openHistory);
document.querySelector('#private-open').addEventListener('click', async () => {
  try {
    await window.nexBrowser.newPrivateTab();
    await window.nexBrowser.closeMenu();
  } catch (error) {
    showError(menuMessage, error);
  }
});

historyList.addEventListener('click', async (event) => {
  const deleteButton = event.target.closest('[data-delete-date]');
  if (deleteButton) {
    try {
      const result = await window.nexBrowser.deleteHistoryDate(deleteButton.dataset.deleteDate);
      renderHistory(result.items);
      historyMessage.textContent = result.error || `${result.deleted} visite(s) supprimée(s).`;
    } catch (error) {
      showError(historyMessage, error);
    }
    return;
  }

  const historyEntry = event.target.closest('[data-history-url]');
  if (!historyEntry) return;
  try {
    await window.nexBrowser.navigate(historyEntry.dataset.historyUrl);
    await window.nexBrowser.closeMenu();
  } catch (error) {
    showError(historyMessage, error);
  }
});

zoomOutButton.addEventListener('click', () => adjustZoom('out'));
zoomInButton.addEventListener('click', () => adjustZoom('in'));
document.querySelector('#zoom-reset').addEventListener('click', () => adjustZoom('reset'));
document.querySelector('#fullscreen-toggle').addEventListener('click', async () => {
  try {
    await window.nexBrowser.toggleFullscreen();
    await window.nexBrowser.closeMenu();
  } catch (error) {
    showError(menuMessage, error);
  }
});
document.querySelector('#clear-data').addEventListener('click', async () => {
  menuMessage.textContent = '';
  try {
    const cleared = await window.nexBrowser.clearSiteData();
    menuMessage.textContent = cleared
      ? 'Cookies et données des sites effacés.'
      : 'Opération annulée.';
  } catch (error) {
    showError(menuMessage, error);
  }
});

refreshZoom();

const searchForm = document.querySelector('#search-form');
const searchInput = document.querySelector('#search-input');

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (!query) return;

  if (/^https?:\/\//i.test(query)) {
    window.location.href = query;
  } else if (/^[\w-]+(?:\.[\w-]+)+(?:[/?#]\S*)?$/.test(query)) {
    window.location.href = `https://${query}`;
  } else {
    window.location.href = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  }
});

document.querySelector('.add-shortcut').addEventListener('click', () => {
  searchInput.focus();
});

# Nortbear

Nortbear is an early Windows desktop browser built with Electron and Chromium. It includes tabs with website icons, Google search, back/forward/reload controls, and locally stored favorites.

The three-dot menu opens in its own window and provides a visit history grouped by local date, per-day history deletion, private tabs, page zoom, fullscreen mode, and an option to clear cookies, cache, and site storage. Private tabs do not add visits to history and their session data is cleared when the last private tab closes.

## Run from source

Install Node.js, open a terminal in this folder, then run:

```powershell
npm install
npm start
```

## Build the Windows installer

```powershell
npm run dist:win
```

The NSIS installer is written to `release/`. The packaged app includes Chromium through Electron.

## Automatic updates

The packaged app checks the GitHub Releases for `fnf2rbzj4z-cyber/Notron-` and downloads newer versions in the background. To publish an update, increment the version in `package.json`, build with `npm run dist:win`, then attach the generated installer, `.blockmap`, and `latest.yml` from `release/` to a new GitHub Release. The update installs when the user chooses **Installer** or quits the app.

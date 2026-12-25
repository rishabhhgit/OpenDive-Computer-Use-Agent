// The only thing the pages can reach: they tell what was pressed, and get what there is to show.
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron')
contextBridge.exposeInMainWorld('opendive', {
  send: (what: string, value?: unknown) => ipcRenderer.send('act', what, value),
  on: (f: (m: unknown) => void) => { ipcRenderer.on('tell', (_, m) => f(m)) },
})

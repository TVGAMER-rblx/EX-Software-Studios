
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('exAPI', {
    executeScript: (code) =>
        ipcRenderer.invoke('scripts:execute', code),

    listScripts: () =>
        ipcRenderer.invoke('scripts:list'),

    saveScript: (name, content) =>
        ipcRenderer.invoke('scripts:save', name, content),

    loadScript: (name) =>
        ipcRenderer.invoke('scripts:load', name),

    deleteScript: (name) =>
        ipcRenderer.invoke('scripts:delete', name),

    checkRoblox: () =>
        ipcRenderer.invoke('roblox:check'),

    onLuaOutput: (callback) => {
        ipcRenderer.on('lua:output', (_event, message) => {
            callback(message);
        });
    }
});

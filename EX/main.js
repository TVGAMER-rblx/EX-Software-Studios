
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');
const { app, BrowserWindow, ipcMain } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const scriptsFolder = path.join(app.getPath('userData'), 'scripts');

// CREATE SCRIPTS FOLDER
function ensureScriptsFolder() {
    if (!fs.existsSync(scriptsFolder)) {
        fs.mkdirSync(scriptsFolder, { recursive: true });
    }
}

// SCRIPT PATH
function getScriptPath(name) {
    if (
        typeof name !== 'string' ||
        !/^[a-zA-Z0-9 _-]{1,60}$/.test(name)
    ) {
        throw new Error('Invalid script name.');
    }

    return path.join(scriptsFolder, name + '.lua');
}

// ROBLOX CLIENT DETECTION
function checkRoblox() {
    return new Promise((resolve) => {
        if (process.platform !== 'win32') {
            resolve({
                running: false,
                message: 'Windows detection unavailable.'
            });
            return;
        }

        execFile(
            'tasklist',
            ['/FI', 'IMAGENAME eq RobloxPlayerBeta.exe', '/FO', 'CSV', '/NH'],
            (error, stdout) => {
                if (error) {
                    resolve({
                        running: false,
                        message: 'Could not check Roblox.'
                    });
                    return;
                }

                const running = stdout
                    .toLowerCase()
                    .includes('robloxplayerbeta.exe');

                resolve({
                    running,
                    message: running
                        ? 'Roblox Client detected!'
                        : 'Roblox is not open.'
                });
            }
        );
    });
}

// CREATE WINDOW
function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 650,
height: 450,
minWidth: 500,
minHeight: 350,
        title: 'EX - Executor Roblox',
        autoHideMenuBar: true,

        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true
        }
    });

    // KEEP EX ABOVE OTHER WINDOWS
    mainWindow.setAlwaysOnTop(true, 'screen-saver');

    mainWindow.loadFile('index.html');
}

// OVERLAY TOGGLE
ipcMain.handle('overlay:toggle', (event, enabled) => {
    const win = BrowserWindow.fromWebContents(event.sender);

    if (win) {
        win.setAlwaysOnTop(enabled, 'screen-saver');
    }

    return { success: true, enabled };
});

// ROBLOX IPC
ipcMain.handle('roblox:check', async () => {
    return await checkRoblox();
});

// SCRIPT MANAGEMENT
ipcMain.handle('scripts:list', async () => {
    ensureScriptsFolder();

    return fs.readdirSync(scriptsFolder)
        .filter(file => file.endsWith('.lua'))
        .map(file => file.slice(0, -4));
});

ipcMain.handle('scripts:save', async (event, name, content) => {
    ensureScriptsFolder();

    const filePath = getScriptPath(name);

    if (typeof content !== 'string' || content.length > 1000000) {
        throw new Error('Invalid script content or file too large.');
    }

    fs.writeFileSync(filePath, content, 'utf8');

    return { success: true, name };
});

ipcMain.handle('scripts:load', async (event, name) => {
    const filePath = getScriptPath(name);

    if (!fs.existsSync(filePath)) {
        throw new Error('Script not found.');
    }

    return fs.readFileSync(filePath, 'utf8');
});

ipcMain.handle('scripts:delete', async (event, name) => {
    const filePath = getScriptPath(name);

    if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
    }

    return { success: true };
});

// LOCAL LUA EXECUTION
ipcMain.handle('scripts:execute', async (event, code) => {
    if (typeof code !== 'string' || !code.trim()) {
        return {
            success: false,
            message: 'Script is empty.'
        };
    }

    const L = lauxlib.luaL_newstate();

    try {
        // Open Lua libraries for local scripts
        lualib.luaL_openlibs(L);

        // PRINT OUTPUT
        lua.lua_pushjsfunction(L, (state) => {
            const count = lua.lua_gettop(state);
            const messages = [];

            for (let i = 1; i <= count; i++) {
                messages.push(
                    to_jsstring(lauxlib.luaL_tolstring(state, i))
                );
                lua.lua_pop(state, 1);
            }

            event.sender.send('lua:output', messages.join('\t'));
            return 0;
        });

        lua.lua_setglobal(L, to_luastring('print'));

        const result = lauxlib.luaL_loadstring(
            L,
            to_luastring(code)
        );

        if (result !== lua.LUA_OK) {
            throw new Error(to_jsstring(lua.lua_tostring(L, -1)));
        }

        const runResult = lua.lua_pcall(L, 0, lua.LUA_MULTRET, 0);

        if (runResult !== lua.LUA_OK) {
            throw new Error(to_jsstring(lua.lua_tostring(L, -1)));
        }

        return {
            success: true,
            message: 'Lua script executed successfully.'
        };

    } catch (error) {
        return {
            success: false,
            message: error.message
        };

    } finally {
        lua.lua_close(L);
    }
});

// START APPLICATION
app.whenReady().then(() => {
    ensureScriptsFolder();
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

// CLOSE APPLICATION
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

export function initializeApp() {
  app.setAppUserModelId('com.finderbar.app');
  app.on('ready', handleReady);
  app.whenReady().then(handleReady);

  app.on('before-quit', (e) => {
    e.preventDefault();
  });
}

export function createMenu() {
  const getAvailableOptions = () => [
    { label: 'Show Finder Bar', accelerator: 'Cmd+Shift+F', action: toggleBar },
    { label: 'Toggle Window Visibility', action: toggleVisibility },
    { type: 'separator' },
    { role: 'quit' },
  ];

  const getMenuItems = (options) => {
    return Menu.buildFromTemplate(options);
  };

  globalMenu?.removeAll();
  const menu = getMenuItems(getAvailableOptions());
  globalMenu = menu;
}
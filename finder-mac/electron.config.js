const path = require('path');
const { app } = require('electron');
const { build } = require('electron-builder');

module.exports = {
  packagerOptions: {
    apps: [{
      name: app.getName(),
      path: `${__dirname}/dist-electron/main.out`,
      executableName: 'FinderBar',
      args: ['--enable-features=WebContentsIsolation']
    }]
  },
  extraMetadata: {
    main: path.resolve(__dirname, 'src/main/index.ts')
  },
  linux: {
    target: [
      { target: 'nodejs' }
    ]
  }
};
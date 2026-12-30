const { app } = require('electron');
const { build } = require('electron-builder');

module.exports = {
  appId: 'com.finderbar.app',
  productName: 'FinderBar',
  directories: {
    output: {
      name: 'FinderBar',
      output: 'dist-electron'
    },
    resources: './build/output'
  },
  extraMetadata: {
    main: 'src/main/index.ts'
  },
  mac: {
    target: [
      { target: 'macos' }
    ],
    category: 'public.app-category.utilities',
    icon: 'build/icons/icon.png',
    hardenedRuntime: true,
    entitlements: undefined
  },
  win: {
    icon: 'build/icons/icon.ico'
  },
  linux: {
    target: ['AppImage', 'deb']
  }
};
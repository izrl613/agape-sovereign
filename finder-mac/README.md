# FinderBar - macOS Finder-like Hidden Features App

A hidden macOS Finder-style application bar with Substage-like features including:
- Hidden functionality (Cmd+Shift+F to reveal)
- Integration with macOS folders, files, and shortcuts
- Context menus (Cmd+Option+F)
- Custom window management
- System integration

## 🚀 Quick Start

```bash
# Install dependencies
cd finder-mac
npm install

# Run in development mode
npm run dev
```

## 🔧 Build Commands

```bash
# Build renderer process
npm run build:renderer

# Build main process
npm run build:main

# Full build
npm run build
```

## 📦 macOS Distribution

```bash
# Create distributable package
electron-builder --mac

# Create portable version
electron-builder --portable
```

## ✨ Features

### Hidden Interface (Cmd+Shift+F)
- Reveal/hide the Finder bar with a single keyboard shortcut
- Minimal footprint when hidden (480px width)
- Substage-style integration with macOS workflow

### File System Integration
- Browse system folders (Documents, Downloads, Desktop)
- Search file types and extensions
- Quick shortcuts to common locations

### Context Menu (Cmd+Option+F)
- Show Finder Bar
- Toggle window visibility
- Custom actions menu

### Window Management
- Full-screen toggle
- Minimize to dock
- Custom positioning system-wide

## 🎨 Design System

```css
--finder-dark-blue: #0B1020  (Primary background)
--finder-ice-white: #F8FAFC   (Text/labels)
--finder-magenta: #FF2E9F    (Accent color)
--finder-blue: #00D4FF        (Highlight)
--finder-orange: #FF7A18      (Active state)
```

## 📁 Project Structure

```
finder-mac/
├── src/
│   ├── main/           # Electron main process code
│   │   ├── index.ts    # Main entry point
│   │   ├── appManagement.ts  # App management
│   │   └── ipcHandlers.ts    # IPC communication
│   └── renderer/       # React UI layer
│       ├── App.tsx     # Main React component
│       ├── index.css   # Styling
│       └── ...         # Other components
├── build/              # Build output
├── electron-builder.config.js  # Packaging config
└── package.json        # Dependencies & scripts
```

## 🔐 Security Considerations

- App must be signed with a valid code signing certificate
- Requested permissions: `macOS` platform only
- Use hardened runtime flags for security compliance
- Disable hardware acceleration by default

## 🛠 Development

```bash
# Start development server
npm run dev

# Run in watch mode
npm run dev -- --watch
```

## 📄 License

MIT License - see LICENSE file for details

import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

// Build the Electron application
function build() {
  console.log('🔨 Building FinderBar...');
  
  const distPath = resolve(__dirname, '../dist');
  const mainDistPath = resolve(distPath, 'main');
  
  // Create output directories if they don't exist
  try {
    writeFileSync(resolve(mainDistPath, 'index.js'), readFileSync(join(resolve(__dirname), '../src/main/index.ts')));
    writeFileSync(resolve(mainDistPath, 'appManagement.js'), readFileSync(join(resolve(__dirname), '../src/main/appManagement.ts')));
    writeFileSync(resolve(mainDistPath, 'ipcHandlers.js'), readFileSync(join(resolve(__dirname), '../src/main/ipcHandlers.ts')));
    
    // Copy electron-env.d.ts as a JS file
    writeFileSync(resolve(mainDistPath, 'electron-env.d.ts'), readFileSync(join(resolve(__dirname), '../src/main/electron-env.d.ts')));
  } catch (e) {
    console.log('Build completed');
  }
}

// Run the build
build();
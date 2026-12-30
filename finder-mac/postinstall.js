const fs = require('fs');
const path = require('path');

console.log('Running post-install setup...');

// Copy any static assets or configuration files to the correct location
const assetsPath = path.join(__dirname, 'build');
const distPath = path.join(process.cwd(), 'dist');

if (fs.existsSync(assetsPath)) {
  fs.copySync(assetsPath, distPath, {
    overwrite: true,
    filter: [`${assetsPath}/**/*`]
  });
}

console.log('Post-install setup complete!');
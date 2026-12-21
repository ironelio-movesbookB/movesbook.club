'use strict';

const fs = require('fs');
const path = require('path');

const root = process.cwd();
const tmpDir = path.join(root, '.tmp');

if (!fs.existsSync(tmpDir)) {
  fs.mkdirSync(tmpDir, { recursive: true });
}

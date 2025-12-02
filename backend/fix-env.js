import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envPath = path.resolve(__dirname, '.env');

console.log('🔧 Fixing .env file...\n');
console.log(`Location: ${envPath}\n`);

// Read the .env file
let envContent = '';
try {
  envContent = fs.readFileSync(envPath, 'utf8');
} catch (error) {
  console.error('❌ Could not read .env file:', error.message);
  process.exit(1);
}

// Fix common issues
let fixed = false;
let lines = envContent.split('\n');
let fixedLines = [];

for (let i = 0; i < lines.length; i++) {
  let line = lines[i];
  const originalLine = line;
  
  // Remove leading/trailing whitespace
  line = line.trim();
  
  // Skip empty lines and comments
  if (!line || line.startsWith('#')) {
    fixedLines.push(originalLine);
    continue;
  }
  
  // Fix EMAIL_USER typo: @gmai.com -> @gmail.com
  if (line.includes('EMAIL_USER=') && line.includes('@gmai.com')) {
    line = line.replace('@gmai.com', '@gmail.com');
    console.log(`✅ Fixed EMAIL_USER typo: @gmai.com -> @gmail.com`);
    fixed = true;
  }
  
  // Remove leading spaces from variable names
  if (line.match(/^\s+[A-Z_]+=/)) {
    line = line.trim();
    console.log(`✅ Removed leading spaces from: ${line.split('=')[0]}`);
    fixed = true;
  }
  
  // Ensure no spaces around the = sign
  if (line.includes(' = ')) {
    line = line.replace(' = ', '=');
    fixed = true;
  }
  
  fixedLines.push(line);
}

// Write back the fixed content
if (fixed) {
  try {
    // Create backup
    const backupPath = envPath + '.backup';
    fs.writeFileSync(backupPath, envContent);
    console.log(`\n📦 Backup created: ${backupPath}`);
    
    // Write fixed content
    fs.writeFileSync(envPath, fixedLines.join('\n'));
    console.log('✅ .env file fixed and saved!\n');
    console.log('Please restart your server for changes to take effect.\n');
  } catch (error) {
    console.error('❌ Error writing .env file:', error.message);
    process.exit(1);
  }
} else {
  console.log('✅ No issues found in .env file format.\n');
  console.log('However, EMAIL_USER and EMAIL_PASS are still not being read.');
  console.log('Please check:');
  console.log('  1. EMAIL_USER=your-email@gmail.com (no spaces before =)');
  console.log('  2. EMAIL_PASS=your-password (no spaces before =)');
  console.log('  3. No quotes around values unless needed');
  console.log('  4. Fix the typo: @gmai.com should be @gmail.com\n');
}



import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envPath = path.resolve(__dirname, '.env');

console.log('📧 Setting up email configuration in .env file...\n');
console.log(`Location: ${envPath}\n`);

// Read the .env file
let envContent = '';
try {
  envContent = fs.readFileSync(envPath, 'utf8');
} catch (error) {
  console.error('❌ Could not read .env file:', error.message);
  process.exit(1);
}

let lines = envContent.split('\n');
let hasEmailUser = false;
let hasEmailPass = false;
let hasEmailHost = false;
let hasEmailPort = false;
let fixedLines = [];

// Process existing lines
for (let i = 0; i < lines.length; i++) {
  let line = lines[i].trim();
  
  // Skip empty lines and comments (but keep them)
  if (!line || line.startsWith('#')) {
    fixedLines.push(lines[i]);
    continue;
  }
  
  // Check and fix EMAIL_USER
  if (line.startsWith('EMAIL_USER=') || line.match(/^\s*EMAIL_USER\s*=/)) {
    hasEmailUser = true;
    // Fix typo and remove spaces
    line = line.replace(/\s+/g, ''); // Remove all spaces
    line = line.replace('@gmai.com', '@gmail.com'); // Fix typo
    if (line.includes('@gmai.com')) {
      console.log('⚠️  Found EMAIL_USER with typo, fixing...');
    }
    fixedLines.push(line);
    continue;
  }
  
  // Check and fix EMAIL_PASS
  if (line.startsWith('EMAIL_PASS=') || line.match(/^\s*EMAIL_PASS\s*=/)) {
    hasEmailPass = true;
    // Remove spaces
    line = line.replace(/\s+/g, '');
    fixedLines.push(line);
    continue;
  }
  
  // Check EMAIL_HOST
  if (line.startsWith('EMAIL_HOST=') || line.match(/^\s*EMAIL_HOST\s*=/)) {
    hasEmailHost = true;
    line = line.replace(/\s+/g, '');
    fixedLines.push(line);
    continue;
  }
  
  // Check EMAIL_PORT
  if (line.startsWith('EMAIL_PORT=') || line.match(/^\s*EMAIL_PORT\s*=/)) {
    hasEmailPort = true;
    line = line.replace(/\s+/g, '');
    fixedLines.push(line);
    continue;
  }
  
  // Keep other lines as-is
  fixedLines.push(lines[i]);
}

// Add missing email variables at the end (before any trailing empty lines)
if (!hasEmailUser || !hasEmailPass) {
  console.log('\n📝 Adding email configuration...\n');
  
  // Remove trailing empty lines
  while (fixedLines.length > 0 && fixedLines[fixedLines.length - 1].trim() === '') {
    fixedLines.pop();
  }
  
  // Add email configuration
  fixedLines.push('');
  fixedLines.push('# Email Configuration (Gmail)');
  fixedLines.push('# IMPORTANT: Use Gmail App Password, not your regular password!');
  
  if (!hasEmailHost) {
    fixedLines.push('EMAIL_HOST=smtp.gmail.com');
  }
  
  if (!hasEmailPort) {
    fixedLines.push('EMAIL_PORT=587');
  }
  
  if (!hasEmailUser) {
    fixedLines.push('EMAIL_USER=morales.ta.bsinfotech@gmail.com');
    console.log('✅ Added EMAIL_USER (fixed typo: @gmai.com -> @gmail.com)');
  }
  
  if (!hasEmailPass) {
    fixedLines.push('EMAIL_PASS=mhrrxwmmvkzvfedj');
    console.log('✅ Added EMAIL_PASS');
  }
}

// Write back
try {
  // Create backup
  const backupPath = envPath + '.backup.' + Date.now();
  fs.writeFileSync(backupPath, envContent);
  console.log(`\n📦 Backup created: ${backupPath}`);
  
  // Write fixed content
  fs.writeFileSync(envPath, fixedLines.join('\n'));
  console.log('✅ .env file updated successfully!\n');
  
  // Verify
  console.log('🔍 Verifying configuration...\n');
  const verifyContent = fs.readFileSync(envPath, 'utf8');
  const emailUserMatch = verifyContent.match(/EMAIL_USER=(.+)/);
  const emailPassMatch = verifyContent.match(/EMAIL_PASS=(.+)/);
  
  if (emailUserMatch) {
    const email = emailUserMatch[1].trim();
    if (email.includes('@gmail.com')) {
      console.log(`✅ EMAIL_USER: ${email.substring(0, 3)}***${email.substring(email.indexOf('@'))}`);
    } else {
      console.log(`⚠️  EMAIL_USER: ${email} (check if correct)`);
    }
  }
  
  if (emailPassMatch) {
    const pass = emailPassMatch[1].trim();
    console.log(`✅ EMAIL_PASS: SET (${pass.length} characters)`);
  }
  
  console.log('\n✅ Configuration complete!');
  console.log('   Please restart your server for changes to take effect.\n');
  
} catch (error) {
  console.error('❌ Error writing .env file:', error.message);
  process.exit(1);
}



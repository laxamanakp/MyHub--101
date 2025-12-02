import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Get current directory (ES modules)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
const envPath = path.resolve(__dirname, '.env');
const result = dotenv.config({ path: envPath });

console.log('🔍 Checking .env file...\n');
console.log(`Location: ${envPath}\n`);

if (result.error) {
  console.error('❌ Error loading .env file:', result.error.message);
  console.error('\nMake sure you have a .env file in the backend folder.');
  process.exit(1);
}

console.log('✅ .env file loaded successfully\n');

// Check required variables
const requiredVars = {
  'DB_HOST': process.env.DB_HOST,
  'DB_USER': process.env.DB_USER,
  'DB_PASSWORD': process.env.DB_PASSWORD,
  'DB_NAME': process.env.DB_NAME,
  'JWT_SECRET': process.env.JWT_SECRET,
  'PORT': process.env.PORT,
  'EMAIL_USER': process.env.EMAIL_USER,
  'EMAIL_PASS': process.env.EMAIL_PASS,
};

console.log('📋 Environment Variables Status:\n');

let hasErrors = false;

for (const [key, value] of Object.entries(requiredVars)) {
  if (value) {
    if (key === 'EMAIL_PASS' || key === 'DB_PASSWORD' || key === 'JWT_SECRET') {
      console.log(`✅ ${key}: SET (${value.length} characters)`);
    } else if (key === 'EMAIL_USER') {
      // Check for common typos
      if (value.includes('@gmai.com')) {
        console.log(`❌ ${key}: ${value} - TYPO DETECTED! Should be 'gmail.com' not 'gmai.com'`);
        hasErrors = true;
      } else {
        console.log(`✅ ${key}: ${value}`);
      }
    } else {
      console.log(`✅ ${key}: ${value}`);
    }
  } else {
    console.log(`⚠️  ${key}: NOT SET`);
    if (key === 'EMAIL_USER' || key === 'EMAIL_PASS') {
      hasErrors = true;
    }
  }
}

// Check optional email variables
console.log('\n📧 Email Configuration (Optional):');
console.log(`   EMAIL_HOST: ${process.env.EMAIL_HOST || 'NOT SET (will use Gmail service)'}`);
console.log(`   EMAIL_PORT: ${process.env.EMAIL_PORT || 'NOT SET (will use Gmail service)'}`);

// Validate email format
if (process.env.EMAIL_USER) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(process.env.EMAIL_USER)) {
    console.log(`\n❌ EMAIL_USER format is invalid: ${process.env.EMAIL_USER}`);
    hasErrors = true;
  }
}

console.log('\n' + '='.repeat(50));

if (hasErrors) {
  console.log('\n❌ Issues found in .env file. Please fix them before starting the server.');
  console.log('\nCommon fixes:');
  console.log('  - Fix email typo: Change @gmai.com to @gmail.com');
  console.log('  - Make sure EMAIL_USER and EMAIL_PASS are set');
  console.log('  - Restart server after making changes\n');
  process.exit(1);
} else {
  console.log('\n✅ All required environment variables are set correctly!');
  console.log('   You can start the server now.\n');
  process.exit(0);
}



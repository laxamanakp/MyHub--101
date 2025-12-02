import nodemailer from 'nodemailer';

/**
 * Email Service for MyHubCares
 * 
 * CONFIGURATION:
 *    - Uses Gmail service
 *    - Requires environment variables:
 *      - EMAIL_USER (Gmail address)
 *      - EMAIL_PASS (Gmail App Password - NOT regular password!)
 * 
 * GMAIL SETUP:
 *    - Enable 2-Step Verification on your Gmail account
 *    - Generate App Password: https://myaccount.google.com/apppasswords
 *    - Use the 16-character app password (not your regular password)
 */

// Create reusable transporter
let transporter = null;

/**
 * Initialize email transporter
 */
function getTransporter() {
  if (transporter) {
    console.log('[Email Service] Using existing transporter');
    return transporter;
  }

  const emailUser = process.env.EMAIL_USER;
  const emailPass = process.env.EMAIL_PASS;
  const emailHost = process.env.EMAIL_HOST;
  const emailPort = process.env.EMAIL_PORT;

  console.log('[Email Service] Initializing email transporter...');
  console.log(`[Email Service] EMAIL_USER: ${emailUser ? emailUser.substring(0, 3) + '***' : 'NOT SET'}`);
  console.log(`[Email Service] EMAIL_PASS: ${emailPass ? 'SET (' + emailPass.length + ' chars)' : 'NOT SET'}`);
  console.log(`[Email Service] EMAIL_HOST: ${emailHost || 'NOT SET (using Gmail service)'}`);
  console.log(`[Email Service] EMAIL_PORT: ${emailPort || 'NOT SET (using Gmail service)'}`);

  if (!emailUser || !emailPass) {
    console.warn('⚠️  Email service not configured. Set EMAIL_USER and EMAIL_PASS environment variables.');
    console.warn('   For Gmail: Use App Password (not regular password)');
    console.warn('   Get App Password: https://myaccount.google.com/apppasswords');
    return null;
  }

  // Validate email format
  if (emailUser && !emailUser.includes('@')) {
    console.error('[Email Service] ❌ Invalid EMAIL_USER format. Should be an email address.');
    return null;
  }

  try {
    // If EMAIL_HOST and EMAIL_PORT are provided, use SMTP configuration
    // Otherwise, use Gmail service (simpler for Gmail)
    if (emailHost && emailPort) {
      console.log(`[Email Service] Using SMTP configuration: ${emailHost}:${emailPort}`);
      transporter = nodemailer.createTransport({
        host: emailHost,
        port: parseInt(emailPort),
        secure: emailPort === '465', // true for 465, false for other ports
        auth: {
          user: emailUser,
          pass: emailPass.trim(), // Remove any whitespace from app password
        },
      });
    } else {
      console.log('[Email Service] Using Gmail service');
      transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: emailUser,
          pass: emailPass.trim(), // Remove any whitespace from app password
        },
      });
    }
    
    console.log('[Email Service] ✅ Transporter created successfully');
    return transporter;
  } catch (error) {
    console.error('[Email Service] ❌ Failed to create transporter:', error.message);
    return null;
  }
}

/**
 * Send email
 * @param {string} to - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} html - HTML content
 * @param {string} text - Plain text content (optional)
 * @returns {Promise<Object>} Result object with success status
 */
export async function sendEmail(to, subject, html, text = null) {
  try {
    console.log(`[Email Service] Attempting to send email to: ${to}`);
    console.log(`[Email Service] Subject: ${subject}`);
    
    const emailTransporter = getTransporter();
    
    if (!emailTransporter) {
      console.error('❌ Email service not configured. Email not sent.');
      console.error(`   Missing EMAIL_USER or EMAIL_PASS in environment variables.`);
      console.error(`   EMAIL_USER: ${process.env.EMAIL_USER ? 'SET' : 'NOT SET'}`);
      console.error(`   EMAIL_PASS: ${process.env.EMAIL_PASS ? 'SET' : 'NOT SET'}`);
      return { 
        success: false, 
        error: 'Email service not configured. Set EMAIL_USER and EMAIL_PASS environment variables.',
        simulated: true 
      };
    }

    const emailUser = process.env.EMAIL_USER;
    const emailFrom = `MyHubCares <${emailUser}>`;

    console.log(`[Email Service] From: ${emailFrom}`);
    console.log(`[Email Service] To: ${to}`);

    const mailOptions = {
      from: emailFrom,
      to: to,
      subject: subject,
      html: html,
      ...(text && { text: text }),
    };

    console.log(`[Email Service] Sending email...`);
    const info = await emailTransporter.sendMail(mailOptions);
    
    console.log('✅ Email sent successfully!');
    console.log(`   Message ID: ${info.messageId}`);
    console.log(`   To: ${to}`);
    console.log(`   Subject: ${subject}`);
    console.log(`   Response: ${info.response}`);
    
    return { 
      success: true, 
      messageId: info.messageId,
      response: info.response 
    };
  } catch (error) {
    console.error('❌ Error sending email:');
    console.error(`   Error message: ${error.message}`);
    console.error(`   Error code: ${error.code}`);
    console.error(`   Error stack: ${error.stack}`);
    
    if (error.code === 'EAUTH') {
      console.error('   ⚠️  Authentication failed. Check your EMAIL_USER and EMAIL_PASS.');
      console.error('   For Gmail: Make sure you\'re using App Password, not regular password.');
      console.error('   Get App Password: https://myaccount.google.com/apppasswords');
    } else if (error.code === 'ECONNECTION' || error.code === 'ETIMEDOUT') {
      console.error('   ⚠️  Connection error. Check your internet connection and email service settings.');
    }
    
    return { 
      success: false, 
      error: error.message,
      errorCode: error.code
    };
  }
}

/**
 * Send MFA verification code via email
 * @param {string} email - Recipient email address
 * @param {string} code - 6-digit MFA code
 * @param {string} username - Username (optional)
 * @returns {Promise<Object>} Result object
 */
export async function sendMFACode(email, code, username = 'User') {
  const subject = 'MyHubCares - Verification Code';
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <style>
        body {
          font-family: Arial, sans-serif;
          line-height: 1.6;
          color: #333;
          max-width: 600px;
          margin: 0 auto;
          padding: 20px;
        }
        .header {
          background: linear-gradient(to right, #D84040, #A31D1D);
          color: white;
          padding: 20px;
          text-align: center;
          border-radius: 8px 8px 0 0;
        }
        .content {
          background: #f9fafb;
          padding: 30px;
          border: 1px solid #e5e7eb;
          border-top: none;
        }
        .code-box {
          background: white;
          border: 2px solid #D84040;
          border-radius: 8px;
          padding: 20px;
          text-align: center;
          margin: 20px 0;
          font-size: 32px;
          font-weight: bold;
          letter-spacing: 8px;
          color: #D84040;
          font-family: 'Courier New', monospace;
        }
        .footer {
          text-align: center;
          padding: 20px;
          color: #6b7280;
          font-size: 12px;
          border-top: 1px solid #e5e7eb;
          margin-top: 20px;
        }
        .warning {
          background: #fef3c7;
          border-left: 4px solid #f59e0b;
          padding: 12px;
          margin: 20px 0;
          border-radius: 4px;
          font-size: 14px;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1 style="margin: 0;">MyHubCares</h1>
        <p style="margin: 10px 0 0 0; opacity: 0.9;">Multi-Factor Authentication</p>
      </div>
      <div class="content">
        <h2 style="color: #1f2937; margin-top: 0;">Verification Code</h2>
        <p>Hello ${username},</p>
        <p>You requested a verification code to complete your login. Use the code below:</p>
        
        <div class="code-box">
          ${code}
        </div>
        
        <div class="warning">
          <strong>⚠️ Security Notice:</strong><br>
          This code will expire in 10 minutes. Do not share this code with anyone. 
          If you didn't request this code, please ignore this email.
        </div>
        
        <p style="margin-top: 20px; color: #6b7280; font-size: 14px;">
          If you're having trouble, you can copy and paste the code above into the verification field.
        </p>
      </div>
      <div class="footer">
        <p style="margin: 0;">This is an automated message from MyHubCares.</p>
        <p style="margin: 5px 0 0 0;">Please do not reply to this email.</p>
      </div>
    </body>
    </html>
  `;

  const text = `
MyHubCares - Verification Code

Hello ${username},

You requested a verification code to complete your login.

Your verification code is: ${code}

This code will expire in 10 minutes. Do not share this code with anyone.

If you didn't request this code, please ignore this email.

---
This is an automated message from MyHubCares.
Please do not reply to this email.
  `.trim();

  return await sendEmail(email, subject, html, text);
}

/**
 * Send notification email
 * @param {string} email - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} message - Email message/content
 * @returns {Promise<Object>} Result object
 */
export async function sendNotification(email, subject, message) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body {
          font-family: Arial, sans-serif;
          line-height: 1.6;
          color: #333;
          max-width: 600px;
          margin: 0 auto;
          padding: 20px;
        }
        .header {
          background: linear-gradient(to right, #D84040, #A31D1D);
          color: white;
          padding: 20px;
          text-align: center;
          border-radius: 8px 8px 0 0;
        }
        .content {
          background: #f9fafb;
          padding: 30px;
          border: 1px solid #e5e7eb;
          border-top: none;
          white-space: pre-wrap;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1 style="margin: 0;">MyHubCares</h1>
      </div>
      <div class="content">
        ${message.replace(/\n/g, '<br>')}
      </div>
    </body>
    </html>
  `;

  return await sendEmail(email, subject, html, message);
}

/**
 * Test email configuration
 * @returns {Promise<Object>} Test result
 */
export async function testEmailConfig() {
  try {
    const emailTransporter = getTransporter();
    
    if (!emailTransporter) {
      return { 
        success: false, 
        error: 'Email service not configured' 
      };
    }

    await emailTransporter.verify();
    return { 
      success: true, 
      message: 'Email service configured correctly' 
    };
  } catch (error) {
    return { 
      success: false, 
      error: error.message 
    };
  }
}

export default {
  sendEmail,
  sendMFACode,
  sendNotification,
  testEmailConfig,
};


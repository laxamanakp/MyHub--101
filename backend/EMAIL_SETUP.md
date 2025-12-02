# Email Service Setup Guide

## Problem: Gmail Not Notifying

The email service was not implemented - emails were only being logged to console, not actually sent. This has been fixed with a proper email service using Nodemailer.

## Setup Instructions

### Step 1: Install Nodemailer

```bash
cd backend
npm install nodemailer
```

### Step 2: Configure Gmail App Password

**IMPORTANT**: You cannot use your regular Gmail password. You need to create an App Password.

1. **Enable 2-Step Verification** (if not already enabled):
   - Go to [Google Account Security](https://myaccount.google.com/security)
   - Enable "2-Step Verification"

2. **Generate App Password**:
   - Go to [App Passwords](https://myaccount.google.com/apppasswords)
   - Select "Mail" and "Other (Custom name)"
   - Enter name: "MyHubCares"
   - Click "Generate"
   - **Copy the 16-character password** (looks like: `abcd efgh ijkl mnop`)

### Step 3: Configure Environment Variables

Create or update `.env` file in the `backend` folder:

**IMPORTANT**: If you don't have a `.env` file, copy `env.example` to `.env`:

```bash
cd backend
cp env.example .env
```

Then edit `.env` and add your email configuration:

```env
# Email Configuration (Gmail)
# IMPORTANT: Use Gmail App Password, not your regular password!
EMAIL_USER=your-email@gmail.com
EMAIL_PASS=your-16-character-app-password
```

**Example**:
```env
EMAIL_USER=myhubcares@gmail.com
EMAIL_PASS=abcdefghijklmnop
```

**Note**: Remove any spaces from the App Password. It should be exactly 16 characters without spaces.

### Step 4: Restart Server

After configuring, restart your backend server:

```bash
npm start
# or
npm run dev
```

## Testing Email Service

The email service will automatically:
- ✅ Send MFA codes via email when MFA is enabled
- ✅ Send appointment reminders (if configured)
- ✅ Send medication reminders (if configured)

## Troubleshooting

### "Email service is not configured" error
**Symptoms**: Error message: "Email service is not configured. Please contact your administrator."

**Solutions**:
1. **Check `.env` file exists**: Make sure you have a `.env` file in the `backend` folder
   ```bash
   cd backend
   ls -la .env  # Should show the file
   ```

2. **Verify environment variables are set**:
   ```bash
   # Check if variables are in .env file
   cat .env | grep EMAIL
   ```
   Should show:
   ```
   EMAIL_USER=your-email@gmail.com
   EMAIL_PASS=your-16-character-app-password
   ```

3. **Restart server**: After adding/updating `.env` file, restart your backend server
   ```bash
   # Stop the server (Ctrl+C) and restart
   npm start
   # or
   npm run dev
   ```

4. **Check server logs**: Look for `[Email Service]` messages in your console to see what's wrong

### "Invalid login" or "EAUTH" error
- Make sure you're using **App Password**, not regular password
- Verify 2-Step Verification is enabled on your Google account
- Check that email address in `EMAIL_USER` is correct
- Make sure there are no extra spaces in the App Password

### Development Mode
**In development mode**, if email is not configured, the system will:
- Still generate the MFA code
- Return the code in the API response (for testing)
- Show the code in an alert on the frontend
- Log warnings in the console

This allows you to test MFA without configuring email, but **you should configure email for production**.

### Emails going to Spam
- Gmail may mark automated emails as spam initially
- Check Spam folder
- Consider using a dedicated email service (SendGrid, AWS SES) for production

## Alternative Email Services

For production, consider using:
- **SendGrid** (free tier: 100 emails/day)
- **AWS SES** (very cheap, $0.10 per 1000 emails)
- **Mailgun** (free tier: 5000 emails/month)

Update `emailService.js` to use their SMTP settings instead of Gmail.

## How It Works

1. **MFA Email Flow**:
   ```
   User logs in → MFA enabled → Generate code → Send email via emailService → User receives email
   ```

2. **Email Service**:
   - Uses Nodemailer library
   - Connects to Gmail SMTP (smtp.gmail.com:587)
   - Sends HTML formatted emails
   - Logs success/failure

3. **Security**:
   - Uses App Password (not regular password)
   - Codes expire in 10 minutes
   - Codes are hashed in database

## Verification

After setup, test by:
1. Enable MFA for a user (Settings → Security → Enable MFA → Email)
2. Try logging in with that user
3. Check email inbox (and spam folder) for verification code

If you see the code in email, setup is successful! ✅


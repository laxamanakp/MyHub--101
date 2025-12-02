import express from "express";
import bcrypt from 'bcryptjs';
import { db } from "../db.js";
import { v4 as uuidv4 } from "uuid";
import { logAudit, getClientIp } from "../utils/auditLogger.js";
import crypto from "crypto";

const router = express.Router();

// Helper function to generate a random 6-digit code
const generateMFACode = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Helper function to hash MFA code
const hashMFACode = async (code) => {
  return await bcrypt.hash(code, 10);
};

// Helper function to verify MFA code
const verifyMFACode = async (code, codeHash) => {
  return await bcrypt.compare(code, codeHash);
};

// Helper function to clean up expired MFA tokens
const cleanupExpiredTokens = async (userId = null) => {
  try {
    if (userId) {
      await db.query(
        "DELETE FROM mfa_tokens WHERE user_id = ? AND expires_at < NOW()",
        [userId]
      );
    } else {
      await db.query(
        "DELETE FROM mfa_tokens WHERE expires_at < NOW()"
      );
    }
  } catch (error) {
    console.error("Error cleaning up expired MFA tokens:", error);
  }
};

// POST /api/mfa/setup - Setup MFA for a user
router.post("/setup", async (req, res) => {
  try {
    const { user_id, method, phone_number, email } = req.body;

    // Validate required fields
    if (!user_id || !method) {
      return res.status(400).json({
        success: false,
        message: "user_id and method are required",
      });
    }

    // Validate method
    if (!['totp', 'sms', 'email'].includes(method)) {
      return res.status(400).json({
        success: false,
        message: "Invalid MFA method. Must be 'totp', 'sms', or 'email'",
      });
    }

    // Validate phone_number for SMS method
    if (method === 'sms' && !phone_number) {
      return res.status(400).json({
        success: false,
        message: "phone_number is required for SMS method",
      });
    }

    // Validate email for email method
    if (method === 'email' && !email) {
      return res.status(400).json({
        success: false,
        message: "email is required for email method",
      });
    }

    // Get user from database
    const [users] = await db.query(
      "SELECT user_id, username, full_name, role, email, phone, mfa_enabled FROM users WHERE user_id = ?",
      [user_id]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const user = users[0];

    // For SMS, use provided phone_number or user's phone
    const phoneToUse = method === 'sms' ? (phone_number || user.phone) : null;
    
    // For email, use provided email or user's email
    const emailToUse = method === 'email' ? (email || user.email) : null;

    // Generate TOTP secret for TOTP method
    let secret = null;
    if (method === 'totp') {
      secret = crypto.randomBytes(32).toString('base64');
    }

    // Update user's MFA settings
    await db.query(
      "UPDATE users SET mfa_enabled = TRUE, updated_at = NOW() WHERE user_id = ?",
      [user_id]
    );

    // Log MFA setup
    await logAudit({
      user_id: user_id,
      user_name: user.full_name || user.username,
      user_role: user.role,
      action: 'UPDATE',
      module: 'Authentication',
      entity_type: 'mfa',
      entity_id: user_id,
      record_id: user_id,
      change_summary: `MFA enabled with method: ${method}`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: "MFA setup successful",
      data: {
        method,
        secret: method === 'totp' ? secret : undefined, // Return secret for TOTP setup
        phone_number: phoneToUse,
        email: emailToUse,
        mfa_enabled: true,
      },
    });
  } catch (error) {
    console.error("MFA setup error:", error);
    res.status(500).json({
      success: false,
      message: "Server error during MFA setup",
      error: error.message,
    });
  }
});

// POST /api/mfa/generate - Generate MFA token (called during login)
router.post("/generate", async (req, res) => {
  try {
    const { user_id, method } = req.body;
    const isDevelopment = process.env.NODE_ENV === 'development';

    // Validate required fields
    if (!user_id || !method) {
      return res.status(400).json({
        success: false,
        message: "user_id and method are required",
      });
    }

    // Validate method
    if (!['totp', 'sms', 'email'].includes(method)) {
      return res.status(400).json({
        success: false,
        message: "Invalid MFA method. Must be 'totp', 'sms', or 'email'",
      });
    }

    // Get user from database
    const [users] = await db.query(
      "SELECT user_id, username, full_name, role, email, phone, mfa_enabled FROM users WHERE user_id = ? AND mfa_enabled = TRUE",
      [user_id]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found or MFA not enabled",
      });
    }

    const user = users[0];
    
    // For admin users, force email method if not already set
    if (user.role === 'admin' && method !== 'email') {
      method = 'email';
    }

    // Clean up expired tokens for this user
    await cleanupExpiredTokens(user_id);

    // Generate MFA code based on method
    let code = null;
    let codeHash = null;
    let secret = null;
    let phone_number = null;
    let email = null;
    let emailSent = false; // Track if email was successfully sent

    if (method === 'totp') {
      // For TOTP, generate a temporary code (in production, use proper TOTP library)
      code = generateMFACode();
      codeHash = await hashMFACode(code);
      // Get or generate TOTP secret (in production, store this securely per user)
      secret = crypto.randomBytes(32).toString('base64');
    } else if (method === 'sms') {
      code = generateMFACode();
      codeHash = await hashMFACode(code);
      phone_number = user.phone;
      
      if (!phone_number) {
        return res.status(400).json({
          success: false,
          message: "User phone number not found. Please update your profile.",
        });
      }

      // TODO: Send SMS via SMS service provider
      console.log(`[MFA SMS] Code for ${user.username}: ${code}`);
    } else if (method === 'email') {
      code = generateMFACode();
      codeHash = await hashMFACode(code);
      email = user.email;

      if (!email) {
        return res.status(400).json({
          success: false,
          message: "User email not found. Please update your profile.",
        });
      }

      // Verify email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({
          success: false,
          message: `Invalid email address format: ${email}`,
        });
      }

      // Check email service configuration before attempting to send
      const { sendMFACode, testEmailConfig } = await import('../utils/emailService.js');
      const configTest = await testEmailConfig();
      
      if (!configTest.success) {
        console.error(`[MFA Email] Email service configuration check failed:`, configTest.error);
        
        // In development mode, allow code to be returned even if email isn't configured
        if (isDevelopment) {
          console.warn(`[MFA Email] ⚠️  Email service not configured. Running in development mode.`);
          console.warn(`[MFA Email] Code will be returned in response for testing purposes.`);
          console.warn(`[MFA Email] To configure email:`);
          console.warn(`[MFA Email] 1. Create a .env file in the backend folder (copy from env.example)`);
          console.warn(`[MFA Email] 2. Set EMAIL_USER=your-email@gmail.com`);
          console.warn(`[MFA Email] 3. Set EMAIL_PASS=your-16-character-app-password`);
          console.warn(`[MFA Email] 4. Get App Password: https://myaccount.google.com/apppasswords`);
          console.warn(`[MFA Email] Generated code for ${user.username}: ${code}`);
          
          // Continue to create MFA token and return code in development
          // Don't return error, just log warning
        } else {
          // In production, return error if email is not configured
          return res.status(500).json({
            success: false,
            message: "Email service is not properly configured. Please contact your administrator.",
            error: "EMAIL_CONFIG_INVALID",
            details: configTest.error,
            setup_instructions: {
              step1: "Create a .env file in the backend folder (copy from env.example)",
              step2: "Set EMAIL_USER=your-email@gmail.com",
              step3: "Set EMAIL_PASS=your-16-character-app-password",
              step4: "Get App Password: https://myaccount.google.com/apppasswords",
              note: "Use Gmail App Password, not your regular password!"
            }
          });
        }
      } else {
        // Email service is configured - attempt to send
        console.log(`[MFA Email] Attempting to send verification code to ${email} for user ${user.username}`);
        
        try {
          const emailResult = await sendMFACode(email, code, user.full_name || user.username);
          
          if (!emailResult.success) {
            console.error(`[MFA Email] Failed to send email to ${email}:`, emailResult.error);
            console.error(`[MFA Email] Error code:`, emailResult.errorCode);
            
            // In development, still allow code to be returned
            if (isDevelopment && emailResult.simulated) {
              console.warn(`[MFA Email] Email sending failed but running in development mode.`);
              console.warn(`[MFA Email] Code will be returned in response: ${code}`);
              // Continue to create token
            } else if (emailResult.simulated) {
              return res.status(500).json({
                success: false,
                message: "Email service not configured. Please contact your administrator to configure email settings.",
                error: "EMAIL_SERVICE_NOT_CONFIGURED",
                details: "EMAIL_USER and EMAIL_PASS environment variables are not set.",
                setup_instructions: {
                  step1: "Create a .env file in the backend folder",
                  step2: "Set EMAIL_USER=your-email@gmail.com",
                  step3: "Set EMAIL_PASS=your-16-character-app-password",
                  step4: "Get App Password: https://myaccount.google.com/apppasswords"
                }
              });
            } else {
              // Email sending failed for other reasons
              return res.status(500).json({
                success: false,
                message: `Failed to send verification email to ${email}. Please try again or contact support.`,
                error: emailResult.error || "EMAIL_SEND_FAILED",
                errorCode: emailResult.errorCode,
              });
            }
          } else {
            console.log(`[MFA Email] ✅ Verification code sent successfully to ${email}`);
            emailSent = true; // Mark email as successfully sent
            if (isDevelopment) {
              console.log(`[MFA Email] Code: ${code} (DEV ONLY - for testing)`);
            }
          }
        } catch (emailError) {
          console.error(`[MFA Email] Exception while sending email:`, emailError);
          
          // In development, still allow code to be returned
          if (isDevelopment) {
            console.warn(`[MFA Email] Exception occurred but running in development mode.`);
            console.warn(`[MFA Email] Code will be returned in response: ${code}`);
            // Continue to create token
          } else {
            return res.status(500).json({
              success: false,
              message: "An error occurred while sending the verification email. Please try again.",
              error: emailError.message || "EMAIL_SEND_EXCEPTION",
            });
          }
        }
      }
    }

    // Create MFA token record
    const mfa_token_id = uuidv4();
    const expires_at = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiration

    await db.query(
      `INSERT INTO mfa_tokens 
        (mfa_token_id, user_id, method, secret, phone_number, code_hash, issued_at, expires_at, attempts) 
       VALUES (?, ?, ?, ?, ?, ?, NOW(), ?, 0)`,
      [mfa_token_id, user_id, method, secret, phone_number, codeHash, expires_at]
    );

    // Log MFA token generation
    await logAudit({
      user_id: user_id,
      user_name: user.full_name || user.username,
      user_role: user.role,
      action: 'CREATE',
      module: 'Authentication',
      entity_type: 'mfa_token',
      entity_id: mfa_token_id,
      record_id: mfa_token_id,
      change_summary: `MFA token generated via ${method}`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    // Determine if code should be returned
    // Return code in development mode if:
    // 1. Method is SMS/TOTP (always in dev)
    // 2. Method is email but email wasn't sent (email not configured in dev)
    const shouldReturnCode = process.env.NODE_ENV === 'development' && 
      (method !== 'email' || !emailSent);
    
    res.json({
      success: true,
      message: emailSent 
        ? `MFA code sent via ${method}` 
        : `MFA code generated${isDevelopment ? ' (Email not configured - code shown for testing)' : ''}`,
      data: {
        mfa_token_id,
        method,
        expires_at,
        // Return code in development mode if email wasn't sent or method is not email
        code: shouldReturnCode ? code : undefined,
        email_sent: method === 'email' ? emailSent : undefined,
        ...(isDevelopment && method === 'email' && !emailSent ? {
          warning: "Email service not configured. Configure EMAIL_USER and EMAIL_PASS in .env file."
        } : {})
      },
    });
  } catch (error) {
    console.error("MFA generate error:", error);
    res.status(500).json({
      success: false,
      message: "Server error during MFA code generation",
      error: error.message,
    });
  }
});

// POST /api/mfa/verify - Verify MFA token
router.post("/verify", async (req, res) => {
  try {
    const { mfa_token_id, code, user_id } = req.body;

    // Validate required fields
    if (!mfa_token_id || !code || !user_id) {
      return res.status(400).json({
        success: false,
        message: "mfa_token_id, code, and user_id are required",
      });
    }

    // Get MFA token from database
    const [tokens] = await db.query(
      `SELECT mfa_token_id, user_id, method, code_hash, expires_at, consumed_at, attempts 
       FROM mfa_tokens 
       WHERE mfa_token_id = ? AND user_id = ?`,
      [mfa_token_id, user_id]
    );

    if (tokens.length === 0) {
      return res.status(404).json({
        success: false,
        message: "MFA token not found or invalid",
      });
    }

    const token = tokens[0];

    // Check if token is expired
    if (new Date(token.expires_at) < new Date()) {
      await logAudit({
        user_id: user_id,
        user_name: 'Unknown',
        user_role: 'unknown',
        action: 'LOGIN',
        module: 'Authentication',
        entity_type: 'mfa_token',
        entity_id: mfa_token_id,
        record_id: mfa_token_id,
        change_summary: `MFA verification failed: Token expired`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'failed',
        error_message: 'MFA token expired',
      });

      return res.status(400).json({
        success: false,
        message: "MFA token has expired. Please request a new code.",
      });
    }

    // Check if token is already consumed
    if (token.consumed_at) {
      return res.status(400).json({
        success: false,
        message: "MFA token has already been used",
      });
    }

    // Check attempts limit (max 5 attempts)
    if (token.attempts >= 5) {
      await logAudit({
        user_id: user_id,
        user_name: 'Unknown',
        user_role: 'unknown',
        action: 'LOGIN',
        module: 'Authentication',
        entity_type: 'mfa_token',
        entity_id: mfa_token_id,
        record_id: mfa_token_id,
        change_summary: `MFA verification failed: Too many attempts`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'failed',
        error_message: 'Too many verification attempts',
      });

      return res.status(400).json({
        success: false,
        message: "Too many verification attempts. Please request a new code.",
      });
    }

    // Verify code
    const isValid = await verifyMFACode(code, token.code_hash);

    if (!isValid) {
      // Increment attempts
      await db.query(
        "UPDATE mfa_tokens SET attempts = attempts + 1 WHERE mfa_token_id = ?",
        [mfa_token_id]
      );

      // Get user info for audit log
      const [users] = await db.query(
        "SELECT username, full_name, role FROM users WHERE user_id = ?",
        [user_id]
      );
      const user = users[0] || { username: 'Unknown', full_name: 'Unknown', role: 'unknown' };

      await logAudit({
        user_id: user_id,
        user_name: user.full_name || user.username,
        user_role: user.role,
        action: 'LOGIN',
        module: 'Authentication',
        entity_type: 'mfa_token',
        entity_id: mfa_token_id,
        record_id: mfa_token_id,
        change_summary: `MFA verification failed: Invalid code (attempt ${token.attempts + 1})`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'failed',
        error_message: 'Invalid MFA code',
      });

      return res.status(401).json({
        success: false,
        message: "Invalid MFA code",
        attempts_remaining: 5 - (token.attempts + 1),
      });
    }

    // Mark token as consumed
    await db.query(
      "UPDATE mfa_tokens SET consumed_at = NOW() WHERE mfa_token_id = ?",
      [mfa_token_id]
    );

    // Get user info for audit log
    const [users] = await db.query(
      "SELECT username, full_name, role FROM users WHERE user_id = ?",
      [user_id]
    );
    const user = users[0] || { username: 'Unknown', full_name: 'Unknown', role: 'unknown' };

    // Log successful MFA verification
    await logAudit({
      user_id: user_id,
      user_name: user.full_name || user.username,
      user_role: user.role,
      action: 'LOGIN',
      module: 'Authentication',
      entity_type: 'mfa_token',
      entity_id: mfa_token_id,
      record_id: mfa_token_id,
      change_summary: `MFA verification successful via ${token.method}`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: "MFA verification successful",
      data: {
        mfa_token_id,
        verified: true,
      },
    });
  } catch (error) {
    console.error("MFA verify error:", error);
    res.status(500).json({
      success: false,
      message: "Server error during MFA verification",
      error: error.message,
    });
  }
});

// POST /api/mfa/disable - Disable MFA for a user
router.post("/disable", async (req, res) => {
  try {
    const { user_id, password } = req.body;

    // Validate required fields
    if (!user_id || !password) {
      return res.status(400).json({
        success: false,
        message: "user_id and password are required",
      });
    }

    // Get user from database
    const [users] = await db.query(
      "SELECT user_id, username, full_name, role, password_hash, mfa_enabled FROM users WHERE user_id = ?",
      [user_id]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const user = users[0];

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);

    if (!isPasswordValid) {
      await logAudit({
        user_id: user_id,
        user_name: user.full_name || user.username,
        user_role: user.role,
        action: 'UPDATE',
        module: 'Authentication',
        entity_type: 'mfa',
        entity_id: user_id,
        record_id: user_id,
        change_summary: `MFA disable failed: Invalid password`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'failed',
        error_message: 'Invalid password',
      });

      return res.status(401).json({
        success: false,
        message: "Invalid password",
      });
    }

    // Disable MFA
    await db.query(
      "UPDATE users SET mfa_enabled = FALSE, updated_at = NOW() WHERE user_id = ?",
      [user_id]
    );

    // Delete all MFA tokens for this user
    await db.query(
      "DELETE FROM mfa_tokens WHERE user_id = ?",
      [user_id]
    );

    // Log MFA disable
    await logAudit({
      user_id: user_id,
      user_name: user.full_name || user.username,
      user_role: user.role,
      action: 'UPDATE',
      module: 'Authentication',
      entity_type: 'mfa',
      entity_id: user_id,
      record_id: user_id,
      change_summary: `MFA disabled for user`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: "MFA disabled successfully",
    });
  } catch (error) {
    console.error("MFA disable error:", error);
    res.status(500).json({
      success: false,
      message: "Server error during MFA disable",
      error: error.message,
    });
  }
});

// GET /api/mfa/status - Get MFA status for a user
router.get("/status/:user_id", async (req, res) => {
  try {
    const { user_id } = req.params;

    // Get user MFA status
    const [users] = await db.query(
      "SELECT user_id, username, full_name, role, mfa_enabled, email, phone FROM users WHERE user_id = ?",
      [user_id]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const user = users[0];

    // Get active MFA tokens count
    const [activeTokens] = await db.query(
      "SELECT COUNT(*) as count FROM mfa_tokens WHERE user_id = ? AND expires_at > NOW() AND consumed_at IS NULL",
      [user_id]
    );

    // Get the most recent MFA method used (if any)
    const [recentToken] = await db.query(
      "SELECT method FROM mfa_tokens WHERE user_id = ? ORDER BY issued_at DESC LIMIT 1",
      [user_id]
    );

    res.json({
      success: true,
      data: {
        user_id: user.user_id,
        mfa_enabled: user.mfa_enabled === 1 || user.mfa_enabled === true,
        method: recentToken[0]?.method || null,
        email: user.email,
        phone: user.phone,
        active_tokens: activeTokens[0]?.count || 0,
      },
    });
  } catch (error) {
    console.error("MFA status error:", error);
    res.status(500).json({
      success: false,
      message: "Server error retrieving MFA status",
      error: error.message,
    });
  }
});

// GET /api/mfa/test-email - Test email configuration
router.get("/test-email", async (req, res) => {
  try {
    const { sendMFACode, testEmailConfig } = await import('../utils/emailService.js');
    
    // Check environment variables first
    const envCheck = {
      EMAIL_USER: process.env.EMAIL_USER ? 'SET (' + process.env.EMAIL_USER.substring(0, 3) + '***)' : 'NOT SET',
      EMAIL_PASS: process.env.EMAIL_PASS ? 'SET (' + process.env.EMAIL_PASS.length + ' chars)' : 'NOT SET',
      NODE_ENV: process.env.NODE_ENV || 'not set',
    };
    
    console.log('[MFA Test] Environment check:', envCheck);
    
    // Test email configuration
    const configTest = await testEmailConfig();
    
    if (!configTest.success) {
      return res.status(400).json({
        success: false,
        message: "Email service not configured",
        error: configTest.error,
        environment: envCheck,
        instructions: {
          step1: "Create or update .env file in backend folder",
          step2: "Add EMAIL_USER=your-email@gmail.com",
          step3: "Add EMAIL_PASS=your-16-character-app-password",
          step4: "Restart the server after updating .env"
        }
      });
    }

    // Try sending a test email
    const testEmail = req.query.email || process.env.EMAIL_USER;
    if (!testEmail) {
      return res.status(400).json({
        success: false,
        message: "Please provide an email address to test. Add ?email=your-email@gmail.com to the URL",
        environment: envCheck,
      });
    }

    const testCode = '123456';
    const emailResult = await sendMFACode(testEmail, testCode, 'Test User');
    
    if (emailResult.success) {
      res.json({
        success: true,
        message: "Test email sent successfully!",
        data: {
          configTest: configTest,
          emailResult: {
            messageId: emailResult.messageId,
            sentTo: testEmail,
          },
          environment: envCheck
        }
      });
    } else {
      res.status(500).json({
        success: false,
        message: "Email configuration is valid but sending failed",
        error: emailResult.error,
        errorCode: emailResult.errorCode,
        configTest: configTest,
        environment: envCheck,
      });
    }
  } catch (error) {
    console.error("Email test error:", error);
    res.status(500).json({
      success: false,
      message: "Server error during email test",
      error: error.message,
    });
  }
});

export default router;


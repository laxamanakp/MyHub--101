// backend/routes/forum.js
import express from 'express';
import { body, validationResult } from 'express-validator';
import { db } from '../db.js';
import { authenticateToken } from './auth.js';
import { logAudit, getClientIp } from '../utils/auditLogger.js';
import { v4 as uuidv4 } from 'uuid';

const router = express.Router();

// Helper functions to map database status to user-facing status
// Database uses: 'pending', 'approved', 'rejected', 'flagged'
// User-facing: 'pending', 'posted', 'decline', 'flagged'
const mapStatusToUser = (dbStatus) => {
  if (dbStatus === 'approved') return 'posted';
  if (dbStatus === 'rejected') return 'decline';
  return dbStatus || 'pending';
};

const mapStatusToDb = (userStatus) => {
  if (userStatus === 'posted') return 'approved';
  if (userStatus === 'decline') return 'rejected';
  return userStatus || 'pending';
};

// Helper function to get patient_id from user
async function getPatientId(userId, email) {
  try {
    // Try to find patient by created_by
    let [patients] = await db.query(
      'SELECT patient_id FROM patients WHERE created_by = ? AND status = "active" LIMIT 1',
      [userId]
    );
    
    // If not found, try by email
    if (patients.length === 0 && email) {
      [patients] = await db.query(
        'SELECT patient_id FROM patients WHERE email = ? AND status = "active" LIMIT 1',
        [email]
      );
    }
    
    return patients.length > 0 ? patients[0].patient_id : null;
  } catch (error) {
    console.error('Error getting patient_id:', error);
    return null;
  }
}

// GET /api/forum/categories - Get all active forum categories
router.get('/categories', async (req, res) => {
  try {
    console.log('[API] GET /api/forum/categories - Fetching categories');
    
    const [categories] = await db.query(`
      SELECT category_id, category_name, category_code, description, icon, is_active
      FROM forum_categories
      WHERE is_active = true
      ORDER BY category_name ASC
    `);
    
    console.log(`[API] Successfully fetched ${categories.length} categories`);
    res.json({
      success: true,
      categories
    });
  } catch (error) {
    console.error('[API] Error fetching categories:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch categories',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// GET /api/forum/posts - Get all forum posts (with filters)
router.get('/posts', async (req, res) => {
  try {
    const { category_id, status = 'posted', limit = 50, offset = 0 } = req.query;
    console.log('[API] GET /api/forum/posts - Fetching posts', { category_id, status, limit, offset });
    
    // Map user-facing status to database status
    const dbStatus = status === 'posted' ? 'approved' : (status === 'decline' ? 'rejected' : status);
    
    let query = `
      SELECT 
        p.post_id,
        p.title,
        p.content,
        p.is_anonymous,
        p.reply_count,
        p.view_count,
        p.is_pinned,
        p.is_locked,
        p.status,
        p.created_at,
        p.updated_at,
        c.category_id,
        c.category_name,
        c.category_code,
        c.icon as category_icon,
        CASE 
          WHEN p.is_anonymous = true THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username)
        END as author_name,
        CASE 
          WHEN p.is_anonymous = true THEN NULL
          ELSE NULL
        END as author_image
      FROM forum_posts p
      INNER JOIN forum_categories c ON p.category_id = c.category_id
      LEFT JOIN patients pat ON p.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE p.status = ?
    `;
    
    const params = [dbStatus];
    
    if (category_id) {
      query += ' AND p.category_id = ?';
      params.push(category_id);
    }
    
    query += ' ORDER BY p.is_pinned DESC, p.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));
    
    const [posts] = await db.query(query, params);
    
    // Get total count
    let countQuery = 'SELECT COUNT(*) as total FROM forum_posts WHERE status = ?';
    const countParams = [status];
    if (category_id) {
      countQuery += ' AND category_id = ?';
      countParams.push(category_id);
    }
    const [countResult] = await db.query(countQuery, countParams);
    const total = countResult[0]?.total || 0;
    
    console.log(`[API] Successfully fetched ${posts.length} posts (total: ${total})`);
    res.json({
      success: true,
      posts,
      total,
      limit: parseInt(limit),
      offset: parseInt(offset)
    });
  } catch (error) {
    console.error('[API] Error fetching posts:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch posts',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// GET /api/forum/posts/:postId - Get a specific post with replies
router.get('/posts/:postId', authenticateToken, async (req, res) => {
  try {
    const { postId } = req.params;
    console.log(`[API] GET /api/forum/posts/${postId} - Fetching post details`);
    
    // Get post details
    const [postDetails] = await db.query(`
      SELECT 
        p.post_id,
        p.title,
        p.content,
        p.is_anonymous,
        p.reply_count,
        p.view_count,
        p.is_pinned,
        p.is_locked,
        p.status,
        p.created_at,
        p.updated_at,
        c.category_id,
        c.category_name,
        c.category_code,
        c.icon as category_icon,
        CASE 
          WHEN p.is_anonymous = true THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username)
        END as author_name,
        CASE 
          WHEN p.is_anonymous = true THEN NULL
          ELSE NULL
        END as author_image
      FROM forum_posts p
      INNER JOIN forum_categories c ON p.category_id = c.category_id
      LEFT JOIN patients pat ON p.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE p.post_id = ? AND p.status = 'approved'
    `, [postId]);
    
    if (postDetails.length === 0) {
      console.log(`[API] Post not found with ID: ${postId}`);
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }
    
    const post = postDetails[0];
    
    // Get replies
    const [replies] = await db.query(`
      SELECT 
        r.reply_id,
        r.content,
        r.is_anonymous,
        r.status,
        r.created_at,
        CASE 
          WHEN r.is_anonymous = true THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username)
        END as author_name,
        CASE 
          WHEN r.is_anonymous = true THEN NULL
          ELSE NULL
        END as author_image
      FROM forum_replies r
      LEFT JOIN patients pat ON r.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE r.post_id = ? AND r.status = 'approved'
      ORDER BY r.created_at ASC
    `, [postId]);
    
    // Update view count
    await db.query(`
      UPDATE forum_posts SET view_count = view_count + 1 WHERE post_id = ?
    `, [postId]);
    
    console.log(`[API] Successfully fetched post with ${replies.length} replies`);
    res.json({
      success: true,
      post,
      replies
    });
  } catch (error) {
    console.error('[API] Error fetching post details:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch post details',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /api/forum/posts - Create a new forum post
router.post('/posts', 
  authenticateToken,
  [
    body('title').trim().isLength({ min: 3, max: 200 }).withMessage('Title must be 3-200 characters'),
    body('content').trim().isLength({ min: 3, max: 5000 }).withMessage('Content must be at least 3 characters'),
    body('category_id').notEmpty().withMessage('Category is required'),
    body('is_anonymous').optional().isBoolean(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('[API] Validation errors:', errors.array());
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    try {
      const { title, content, category_id, is_anonymous = true } = req.body;
      const userId = req.user.user_id;
      const userEmail = req.user.email;
      
      console.log(`[API] Creating new post: ${title} by user ${userId}`);
      
      // Verify category exists and is active
      const [categoryCheck] = await db.query(`
        SELECT category_id FROM forum_categories WHERE category_id = ? AND is_active = true
      `, [category_id]);
      
      if (categoryCheck.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or inactive category'
        });
      }
      
      // Get patient_id if not anonymous
      let patientId = null;
      if (!is_anonymous) {
        patientId = await getPatientId(userId, userEmail);
        if (!patientId) {
          console.log('Warning: Could not find patient_id for user, posting as anonymous');
        }
      }
      
      const postId = uuidv4();
      
      // Create the post
      await db.query(`
        INSERT INTO forum_posts (
          post_id, patient_id, category_id, title, content, 
          is_anonymous, status, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 'pending', NOW(), NOW())
      `, [postId, patientId, category_id, title, content, is_anonymous]);
      
      console.log(`[API] Post created with ID: ${postId}`);
      
      // Log audit entry
      await logAudit({
        user_id: userId,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'CREATE',
        module: 'Forum',
        entity_type: 'forum_post',
        entity_id: postId,
        record_id: postId,
        new_value: {
          title: title.substring(0, 100),
          category_id,
          is_anonymous
        },
        change_summary: `New forum post created: ${title.substring(0, 50)}...`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });
      
      res.status(201).json({
        success: true,
        message: 'Post created successfully and is pending moderation',
        postId
      });
    } catch (error) {
      console.error('[API] Error creating post:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to create post',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// POST /api/forum/posts/:postId/replies - Create a reply to a post
router.post('/posts/:postId/replies', 
  authenticateToken,
  async (req, res) => {
    try {
      const { postId } = req.params;
      const { is_anonymous = true } = req.body;
      const content = (req.body.content || '').trim();
      
      // Minimal validation - just check content exists
      if (!content || content.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Comment cannot be empty'
        });
      }
      const userId = req.user.user_id;
      const userEmail = req.user.email;
      
      // Verify post exists and is approved (status = 'approved' in DB, shown as 'posted' to users)
      const [postCheck] = await db.query(`
        SELECT post_id, is_locked, status FROM forum_posts 
        WHERE post_id = ? AND status = 'approved'
      `, [postId]);
      
      if (postCheck.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Post not found or not approved'
        });
      }
      
      if (postCheck[0].is_locked) {
        return res.status(403).json({
          success: false,
          message: 'Post is locked and cannot receive replies'
        });
      }
      
      console.log(`[API] Adding reply to post ${postId} by user ${userId}`);
      
      // Get patient_id if not anonymous
      let patientId = null;
      if (!is_anonymous) {
        patientId = await getPatientId(userId, userEmail);
        if (!patientId) {
          console.log('Warning: Could not find patient_id for user, replying as anonymous');
        }
      }
      
      const replyId = uuidv4();
      
      // Create the reply with status 'approved' so it's visible immediately (like Facebook comments)
      await db.query(`
        INSERT INTO forum_replies (
          reply_id, post_id, patient_id, content, is_anonymous, status, created_at
        )
        VALUES (?, ?, ?, ?, ?, 'approved', NOW())
      `, [replyId, postId, patientId, content, is_anonymous]);
      
      // Update reply count
      await db.query(`
        UPDATE forum_posts SET reply_count = reply_count + 1, updated_at = NOW() WHERE post_id = ?
      `, [postId]);
      
      console.log(`[API] Reply created with ID: ${replyId}`);
      
      // Log audit entry
      await logAudit({
        user_id: userId,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'CREATE',
        module: 'Forum',
        entity_type: 'forum_reply',
        entity_id: replyId,
        record_id: replyId,
        new_value: {
          post_id: postId,
          content: content.substring(0, 100) + '...',
          is_anonymous
        },
        change_summary: `New reply added to post ${postId}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });
      
      res.status(201).json({
        success: true,
        message: 'Reply created successfully and is pending moderation',
        replyId
      });
    } catch (error) {
      console.error('[API] Error creating reply:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to create reply',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// Legacy endpoint: GET /api/forum/threads (for backward compatibility)
// Maps to posts endpoint
router.get('/threads', authenticateToken, async (req, res) => {
  try {
    console.log('[API] GET /api/forum/threads - Fetching threads');
    const { category, status, limit = 50, offset = 0 } = req.query;
    
    // First, check if the forum_posts table exists
    try {
      const [tableCheck] = await db.query(`
        SELECT COUNT(*) as count FROM information_schema.tables 
        WHERE table_schema = DATABASE() 
        AND table_name = 'forum_posts'
      `);
      
      if (tableCheck[0].count === 0) {
        console.log('[API] Forum posts table does not exist. Returning empty array.');
        return res.json({
          success: true,
          threads: []
        });
      }
    } catch (checkError) {
      console.error('[API] Error checking tables:', checkError.message);
      // Continue anyway - the query will fail gracefully if table doesn't exist
    }
    
    // Default to showing both approved and pending posts (for development/testing)
    // In production, you might want to default to 'approved' only
    // Map category code to category_id if needed
    let category_id = null;
    if (category && category !== 'all') {
      try {
        const [categories] = await db.query(
          'SELECT category_id FROM forum_categories WHERE category_code = ? AND is_active = true',
          [category]
        );
        if (categories.length > 0) {
          category_id = categories[0].category_id;
        }
      } catch (catError) {
        console.error('[API] Error fetching category:', catError.message);
      }
    }
    
    // Build query similar to posts endpoint
    // Show both approved and pending by default, or use specified status
    // Map user-facing status to database status
    const dbStatus = status ? (status === 'posted' ? 'approved' : (status === 'decline' ? 'rejected' : status)) : null;
    const statusParams = dbStatus ? [dbStatus] : ['approved', 'pending'];
    const statusWhere = dbStatus ? 'p.status = ?' : 'p.status IN (?, ?)';
    
    // Check which columns exist to handle both old and new table structures
    let hasCategoryId = false;
    let hasPatientId = false;
    let hasTitle = false;
    let hasStatus = false;
    let hasReplyCount = false;
    let hasViewCount = false;
    let hasIsPinned = false;
    let hasIsLocked = false;
    let hasIsAnonymous = false;
    let hasAuthorId = false;
    
    try {
      const [columns] = await db.query(`
        SELECT COLUMN_NAME 
        FROM information_schema.COLUMNS 
        WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = 'forum_posts'
      `);
      
      const columnNames = columns.map(col => col.COLUMN_NAME);
      hasCategoryId = columnNames.includes('category_id');
      hasPatientId = columnNames.includes('patient_id');
      hasTitle = columnNames.includes('title');
      hasStatus = columnNames.includes('status');
      hasReplyCount = columnNames.includes('reply_count');
      hasViewCount = columnNames.includes('view_count');
      hasIsPinned = columnNames.includes('is_pinned');
      hasIsLocked = columnNames.includes('is_locked');
      hasIsAnonymous = columnNames.includes('is_anonymous');
      hasAuthorId = columnNames.includes('author_id');
      
      console.log('[API] Forum columns detected:', { 
        hasCategoryId, hasPatientId, hasTitle, hasStatus, 
        hasReplyCount, hasViewCount, hasIsPinned, hasIsLocked, 
        hasIsAnonymous, hasAuthorId 
      });
    } catch (colErr) {
      console.error('[API] Error checking columns:', colErr.message);
      // If we can't check columns, assume old structure
      hasAuthorId = true;
    }
    
    // Build query based on available columns
    let query = `
      SELECT 
        p.post_id as topic_id,
        p.post_id,
        ${hasTitle ? 'COALESCE(p.title, "")' : '""'} as title,
        COALESCE(p.content, '') as description,
        ${hasReplyCount ? 'COALESCE(p.reply_count, 0)' : '0'} as post_count,
        ${hasViewCount ? 'COALESCE(p.view_count, 0)' : '0'} as views,
        ${hasIsPinned ? 'COALESCE(p.is_pinned, 0)' : '0'} as is_pinned,
        ${hasIsLocked ? 'COALESCE(p.is_locked, 0)' : '0'} as is_locked,
        ${hasStatus ? 'COALESCE(p.status, "approved")' : '"approved"'} as status,
        ${hasIsAnonymous ? 'COALESCE(p.is_anonymous, 1)' : '1'} as is_anonymous,
        ${hasPatientId ? 'p.patient_id' : 'NULL as patient_id'},
        p.created_at,
        COALESCE(p.updated_at, p.created_at) as last_post_at`;
    
    // Add category join if category_id exists, otherwise use default
    if (hasCategoryId) {
      query += `,
        COALESCE(c.category_code, 'general') as category,
        COALESCE(c.category_name, 'General') as category_name`;
    } else {
      query += `,
        'general' as category,
        'General' as category_name`;
    }
    
    // Add author info
    if (hasPatientId && hasIsAnonymous) {
      query += `,
        CASE 
          WHEN COALESCE(p.is_anonymous, 1) = 1 THEN 'Anonymous User'
          WHEN p.patient_id IS NULL THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username, 'Anonymous User')
        END as username,
        CASE 
          WHEN COALESCE(p.is_anonymous, 1) = 1 THEN NULL
          WHEN p.patient_id IS NULL THEN NULL
          ELSE NULL
        END as profile_image,
        CASE 
          WHEN COALESCE(p.is_anonymous, 1) = 1 THEN 'Anonymous User'
          WHEN p.patient_id IS NULL THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username, 'Anonymous User')
        END as full_name,
        pat.created_by as author_id`;
    } else if (hasAuthorId) {
      // Use old structure with author_id
      query += `,
        COALESCE(u.full_name, u.username, 'Anonymous User') as username,
        NULL as profile_image,
        COALESCE(u.full_name, u.username, 'Anonymous User') as full_name,
        p.author_id`;
    } else {
      // Fallback if neither structure is available
      query += `,
        'Anonymous User' as username,
        NULL as profile_image,
        'Anonymous User' as full_name,
        NULL as author_id`;
    }
    
    query += `
      FROM forum_posts p`;
    
    // Add joins based on available columns
    if (hasCategoryId) {
      query += ` LEFT JOIN forum_categories c ON p.category_id = c.category_id`;
    }
    
    if (hasPatientId && hasIsAnonymous) {
      query += ` LEFT JOIN patients pat ON p.patient_id = pat.patient_id
        LEFT JOIN users u ON pat.created_by = u.user_id`;
    } else if (hasAuthorId) {
      // Old structure: join directly to users via author_id
      query += ` LEFT JOIN users u ON p.author_id = u.user_id`;
    }
    // If neither structure exists, don't add any joins
    
    query += ` WHERE 1=1`;
    
    const params = [];
    
    // Only filter by status if status column exists (check by trying to use it)
    // For now, we'll check if status column exists by wrapping in a subquery
    // If status doesn't exist, we'll just get all posts
    try {
      // Check if status column exists
      const [colCheck] = await db.query(`
        SELECT COUNT(*) as exists_col 
        FROM information_schema.COLUMNS 
        WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = 'forum_posts' 
        AND COLUMN_NAME = 'status'
      `);
      
      if (colCheck[0].exists_col > 0) {
        // Status column exists, check if user is admin
        // Check if user is admin - verify role from database
        let userRole = req.user?.role;
        if (!userRole && req.user?.user_id) {
          try {
            const [userCheck] = await db.query('SELECT role FROM users WHERE user_id = ?', [req.user.user_id]);
            if (userCheck.length > 0) {
              userRole = userCheck[0].role;
            }
          } catch (err) {
            console.error('[API] Error checking user role:', err);
          }
        }
        
        const isUserAdmin = userRole === 'admin' || userRole === 'super_admin';
        console.log('[API] User role check:', { 
          user_id: req.user?.user_id, 
          role: userRole, 
          isUserAdmin 
        });
        
        if (isUserAdmin) {
          // Admins see ALL posts (pending, approved, rejected) for moderation
          if (status) {
            // If specific status requested, filter by it (map 'posted' to 'approved')
            const dbStatus = status === 'posted' ? 'approved' : (status === 'decline' ? 'rejected' : status);
            query += ' AND COALESCE(p.status, "pending") = ?';
            params.push(dbStatus);
          } else {
            // Show ALL statuses for admins - no filter
            console.log('[API] Admin user - showing ALL posts (pending, approved, rejected)');
          }
        } else {
          // Non-admins only see approved posts (visible on forum)
          query += ' AND COALESCE(p.status, "approved") = ?';
          params.push('approved');
          console.log('[API] Non-admin user - showing only approved posts');
        }
      } else {
        // Status column doesn't exist, get all posts (they're all "approved" by default)
        console.log('[API] Status column not found, returning all posts');
      }
    } catch (checkErr) {
      console.error('[API] Error checking status column:', checkErr.message);
      // Continue without status filter
    }
    
    if (category_id && hasCategoryId) {
      query += ' AND p.category_id = ?';
      params.push(category_id);
    }
    
    // Order by is_pinned if it exists, otherwise just by created_at
    if (hasIsPinned) {
      query += ' ORDER BY COALESCE(p.is_pinned, 0) DESC, p.created_at DESC LIMIT ? OFFSET ?';
    } else {
      query += ' ORDER BY p.created_at DESC LIMIT ? OFFSET ?';
    }
    params.push(parseInt(limit), parseInt(offset));
    
    console.log('[API] Executing query:', query.substring(0, 200) + '...');
    console.log('[API] Query params:', params);
    
    let threads = [];
    try {
      [threads] = await db.query(query, params);
      console.log(`[API] Found ${threads.length} threads`);
    } catch (queryError) {
      console.error('[API] Query execution error:', queryError.message);
      console.error('[API] Query:', query);
      
      // If query fails, try a simpler fallback query
      try {
        console.log('[API] Attempting fallback query...');
        const fallbackQuery = `
          SELECT 
            p.post_id as topic_id,
            p.post_id,
            '' as title,
            COALESCE(p.content, '') as description,
            p.created_at,
            COALESCE(p.updated_at, p.created_at) as last_post_at,
            'general' as category,
            'General' as category_name,
            'Anonymous User' as username,
            NULL as profile_image,
            'Anonymous User' as full_name,
            0 as post_count,
            0 as views,
            0 as total_reactions,
            0 as is_pinned,
            0 as is_locked,
            'approved' as status,
            1 as is_anonymous
          FROM forum_posts p
          ORDER BY p.created_at DESC
          LIMIT ? OFFSET ?
        `;
        [threads] = await db.query(fallbackQuery, [parseInt(limit), parseInt(offset)]);
        console.log(`[API] Fallback query found ${threads.length} threads`);
      } catch (fallbackError) {
        console.error('[API] Fallback query also failed:', fallbackError.message);
        // Return empty array instead of error
        threads = [];
      }
    }
    
    // Get reaction counts for each thread if needed
    const threadIds = threads.map(t => t.post_id || t.topic_id).filter(Boolean);
    let reactionCounts = {};
    
    if (threadIds.length > 0) {
      try {
        const [reactions] = await db.query(`
          SELECT post_id, COUNT(*) as count
          FROM forum_reactions
          WHERE post_id IN (?)
          GROUP BY post_id
        `, [threadIds]);
        
        reactions.forEach(r => {
          reactionCounts[r.post_id] = r.count;
        });
      } catch (reactionErr) {
        console.log('[API] Could not fetch reaction counts:', reactionErr.message);
        // Continue without reaction counts
      }
    }
    
    // Format as threads (for backward compatibility) and map status
    // For admins, keep 'pending' as 'pending', only map 'approved' -> 'posted' and 'rejected' -> 'decline'
    // For non-admins, they only see 'approved' which maps to 'posted'
    const formattedThreads = threads.map(thread => {
      let mappedStatus = thread.status;
      if (thread.status === 'approved') {
        mappedStatus = 'posted';
      } else if (thread.status === 'rejected') {
        mappedStatus = 'decline';
      }
      // Keep 'pending' as 'pending' for admins
      
      return {
        ...thread,
        status: mappedStatus,
        tags: thread.tags || [], // Empty tags for now
        total_reactions: reactionCounts[thread.post_id || thread.topic_id] || 0
      };
    });
    
    res.json({
      success: true,
      threads: formattedThreads
    });
  } catch (error) {
    console.error('[API] Error fetching threads:', error.message);
    console.error('[API] Error stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch threads',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Legacy endpoint: GET /api/forum/threads/:threadId (for backward compatibility)
// Aligned with Module 12 structure
router.get('/threads/:threadId', authenticateToken, async (req, res) => {
  try {
    const { threadId } = req.params;
    console.log(`[API] GET /api/forum/threads/${threadId} - Fetching thread details`);
    
    // Check if user is admin - verify role from database
    let userRole = req.user?.role;
    if (!userRole && req.user?.user_id) {
      try {
        const [userCheck] = await db.query('SELECT role FROM users WHERE user_id = ?', [req.user.user_id]);
        if (userCheck.length > 0) {
          userRole = userCheck[0].role;
        }
      } catch (err) {
        console.error('[API] Error checking user role:', err);
      }
    }
    
    const isUserAdmin = userRole === 'admin' || userRole === 'super_admin';
    console.log('[API] Thread details - User role check:', { 
      user_id: req.user?.user_id, 
      role: userRole, 
      isUserAdmin 
    });
    
    // Simplified query aligned with Module 12 - try direct query first
    let query = `
      SELECT 
        p.post_id,
        COALESCE(p.title, '') as title,
        COALESCE(p.content, '') as content,
        COALESCE(p.is_anonymous, 1) as is_anonymous,
        COALESCE(p.reply_count, 0) as reply_count,
        COALESCE(p.view_count, 0) as view_count,
        COALESCE(p.is_pinned, 0) as is_pinned,
        COALESCE(p.is_locked, 0) as is_locked,
        COALESCE(p.status, 'pending') as status,
        p.patient_id,
        p.created_at,
        COALESCE(p.updated_at, p.created_at) as updated_at,
        COALESCE(c.category_code, 'general') as category_code,
        COALESCE(c.category_name, 'General') as category_name,
        COALESCE(c.icon, '💬') as category_icon,
        CASE 
          WHEN COALESCE(p.is_anonymous, 1) = 1 THEN 'Anonymous User'
          WHEN p.patient_id IS NULL THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username, 'Anonymous User')
        END as username,
        CASE 
          WHEN COALESCE(p.is_anonymous, 1) = 1 THEN 'Anonymous User'
          WHEN p.patient_id IS NULL THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username, 'Anonymous User')
        END as full_name,
        CASE 
          WHEN COALESCE(p.is_anonymous, 1) = 1 THEN NULL
          WHEN p.patient_id IS NULL THEN NULL
          ELSE NULL
        END as profile_image,
        pat.created_by as author_id
      FROM forum_posts p
      LEFT JOIN forum_categories c ON p.category_id = c.category_id
      LEFT JOIN patients pat ON p.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE p.post_id = ?
    `;
    
    // Add status filter - Only 'approved' status (mapped to 'posted') appears on forum for non-admins
    // Admins see all statuses (pending, approved/rejected) for moderation
    if (!isUserAdmin) {
      query += ` AND COALESCE(p.status, 'approved') = 'approved'`;
    }
    
    console.log('[API] Executing thread query for:', threadId);
    
    let postDetails = [];
    try {
      [postDetails] = await db.query(query, [threadId]);
    } catch (queryError) {
      console.error('[API] Query execution error:', queryError.message);
      console.error('[API] Full query:', query);
      
      // Try fallback without joins
      try {
        console.log('[API] Attempting fallback query without joins...');
        const fallbackQuery = `
          SELECT 
            p.post_id,
            COALESCE(p.content, '') as content,
            p.created_at,
            COALESCE(p.updated_at, p.created_at) as updated_at,
            'general' as category_code,
            'General' as category_name,
            'Anonymous User' as username,
            'Anonymous User' as full_name,
            NULL as profile_image,
            0 as reply_count,
            0 as view_count,
            0 as is_pinned,
            0 as is_locked,
            'approved' as status,
            1 as is_anonymous,
            NULL as author_id
          FROM forum_posts p
          WHERE p.post_id = ?
          LIMIT 1
        `;
        [postDetails] = await db.query(fallbackQuery, [threadId]);
        console.log('[API] Fallback query succeeded');
      } catch (fallbackError) {
        console.error('[API] Fallback query also failed:', fallbackError.message);
        throw queryError; // Throw original error
      }
    }
    
    if (postDetails.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Thread not found'
      });
    }
    
    const post = postDetails[0];
    
    // Get replies - check if forum_replies table exists and has required columns
    let replies = [];
    try {
      const [replyColumns] = await db.query(`
        SELECT COLUMN_NAME 
        FROM information_schema.COLUMNS 
        WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = 'forum_replies'
      `);
      
      const replyColumnNames = replyColumns.map(col => col.COLUMN_NAME);
      const hasReplyPatientId = replyColumnNames.includes('patient_id');
      const hasReplyIsAnonymous = replyColumnNames.includes('is_anonymous');
      const hasReplyStatus = replyColumnNames.includes('status');
      
      let replyQuery = `
        SELECT 
          r.reply_id,
          r.content,
          ${hasReplyIsAnonymous ? 'COALESCE(r.is_anonymous, 1)' : '1'} as is_anonymous,
          ${hasReplyStatus ? 'COALESCE(r.status, "approved")' : '"approved"'} as status,
          r.created_at`;
      
      if (hasReplyPatientId && hasReplyIsAnonymous) {
        replyQuery += `,
          CASE 
            WHEN COALESCE(r.is_anonymous, 1) = 1 THEN 'Anonymous User'
            WHEN r.patient_id IS NULL THEN 'Anonymous User'
            ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username, 'Anonymous User')
          END as author_name,
          CASE 
            WHEN COALESCE(r.is_anonymous, 1) = 1 THEN NULL
            WHEN r.patient_id IS NULL THEN NULL
            ELSE NULL
          END as author_image`;
      } else {
        replyQuery += `,
          'Anonymous User' as author_name,
          NULL as author_image`;
      }
      
      replyQuery += `
        FROM forum_replies r`;
      
      if (hasReplyPatientId && hasReplyIsAnonymous) {
        replyQuery += ` LEFT JOIN patients pat ON r.patient_id = pat.patient_id
          LEFT JOIN users u ON pat.created_by = u.user_id`;
      }
      
      replyQuery += ` WHERE r.post_id = ?`;
      
      // Admins can see all replies (pending, approved, rejected)
      // Non-admins only see approved replies
      if (hasReplyStatus) {
        const isUserAdmin = req.user && (req.user.role === 'admin' || req.user.role === 'super_admin');
        if (isUserAdmin) {
          // Admins see pending and approved replies for moderation
          replyQuery += ` AND COALESCE(r.status, 'approved') IN ('pending', 'approved')`;
        } else {
          // Non-admins only see approved replies (visible)
          replyQuery += ` AND COALESCE(r.status, 'approved') = 'approved'`;
        }
      }
      
      replyQuery += ` ORDER BY r.created_at ASC`;
      
      [replies] = await db.query(replyQuery, [threadId]);
    } catch (replyErr) {
      console.error('[API] Error fetching replies:', replyErr.message);
      // Continue with empty replies array
      replies = [];
    }
    
    // Update view count (try to update, ignore if column doesn't exist)
    try {
      await db.query(`
        UPDATE forum_posts SET view_count = COALESCE(view_count, 0) + 1 WHERE post_id = ?
      `, [threadId]);
    } catch (updateErr) {
      // Column might not exist, continue without updating view count
      console.log('[API] Could not update view count (column may not exist):', updateErr.message);
    }
    
    // Get reactions for the post and replies
    const postIds = [threadId, ...replies.map(r => r.reply_id).filter(Boolean)];
    let reactions = {};
    let userReactions = {};
    
    if (postIds.length > 0) {
      try {
        // Check if forum_reactions table exists
        const [tables] = await db.query(`
          SELECT TABLE_NAME 
          FROM information_schema.TABLES 
          WHERE TABLE_SCHEMA = DATABASE() 
          AND TABLE_NAME = 'forum_reactions'
        `);
        
        if (tables.length > 0) {
          // Get reaction counts grouped by post and type
          const placeholders = postIds.map(() => '?').join(',');
          const [reactionData] = await db.query(`
            SELECT 
              post_id,
              reaction_type,
              COUNT(*) as count
            FROM forum_reactions
            WHERE post_id IN (${placeholders})
            GROUP BY post_id, reaction_type
          `, postIds);
          
          reactionData.forEach(r => {
            if (!reactions[r.post_id]) {
              reactions[r.post_id] = {};
            }
            reactions[r.post_id][r.reaction_type] = parseInt(r.count) || 0;
          });
          
          // Get user's reactions if authenticated
          if (req.user && req.user.user_id) {
            const [userReactionData] = await db.query(`
              SELECT post_id, reaction_type
              FROM forum_reactions
              WHERE post_id IN (${placeholders}) AND user_id = ?
            `, [...postIds, req.user.user_id]);
            
            userReactionData.forEach(r => {
              if (!userReactions[r.post_id]) {
                userReactions[r.post_id] = [];
              }
              userReactions[r.post_id].push(r.reaction_type);
            });
          }
        }
      } catch (reactionErr) {
        console.error('[API] Error fetching reactions:', reactionErr.message);
        console.error('[API] Reaction error stack:', reactionErr.stack);
        // Continue without reactions
      }
    }
    
    // Transform to thread format aligned with Module 12 structure
    res.json({
      success: true,
      thread: {
        topic_id: post.post_id,
        post_id: post.post_id,
        title: post.title || '',
        description: post.content || '',
        category: post.category_code || 'general',
        category_name: post.category_name || 'General',
        created_at: post.created_at,
        updated_at: post.updated_at,
        username: post.username || post.full_name || 'Anonymous User',
        full_name: post.full_name || post.username || 'Anonymous User',
        profile_image: post.profile_image || null,
        is_pinned: post.is_pinned || 0,
        is_locked: post.is_locked || 0,
        status: mapStatusToUser(post.status),
        author_id: post.author_id || null,
        reply_count: post.reply_count || 0,
        view_count: post.view_count || 0,
        is_anonymous: post.is_anonymous || 1,
        reactions: reactions[threadId] || {},
        user_reactions: userReactions[threadId] || []
      },
      posts: replies.map(reply => ({
        post_id: reply.reply_id,
        reply_id: reply.reply_id,
        content: reply.content || '',
        created_at: reply.created_at,
        username: reply.author_name || 'Anonymous User',
        full_name: reply.author_name || 'Anonymous User',
        profile_image: reply.author_image || null,
        is_anonymous: reply.is_anonymous || 1,
        reactions: reactions[reply.reply_id] || {},
        user_reactions: userReactions[reply.reply_id] || []
      }))
    });
  } catch (error) {
    console.error('[API] Error fetching thread:', error.message);
    console.error('[API] Error stack:', error.stack);
    console.error('[API] Thread ID:', threadId);
    console.error('[API] User ID:', req.user?.user_id);
    console.error('[API] User Role:', req.user?.role);
    
    // Try absolute simplest query as last resort
    try {
      console.log('[API] Attempting absolute simplest query...');
      const [simplePost] = await db.query(`
        SELECT post_id, content, created_at
        FROM forum_posts
        WHERE post_id = ?
        LIMIT 1
      `, [threadId]);
      
      if (simplePost.length > 0) {
        return res.json({
          success: true,
          thread: {
            topic_id: simplePost[0].post_id,
            post_id: simplePost[0].post_id,
            title: '',
            description: simplePost[0].content || '',
            category: 'general',
            category_name: 'General',
            created_at: simplePost[0].created_at,
            updated_at: simplePost[0].created_at,
            username: 'Anonymous User',
            full_name: 'Anonymous User',
            profile_image: null,
            is_pinned: 0,
            is_locked: 0,
            status: 'posted',
            author_id: null,
            reply_count: 0,
            view_count: 0,
            is_anonymous: 1,
            reactions: {},
            user_reactions: []
          },
          posts: []
        });
      }
    } catch (simpleError) {
      console.error('[API] Even simplest query failed:', simpleError.message);
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to fetch thread',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Legacy endpoint: POST /api/forum/threads (for backward compatibility)
// Any patient can create a post - status will be 'pending' for admin moderation
router.post('/threads', 
  authenticateToken,
  [
    body('title').notEmpty().withMessage('Title is required').trim().isLength({ min: 3, max: 200 }).withMessage('Title must be 3-200 characters'),
    body('content').notEmpty().withMessage('Content is required').trim().isLength({ min: 3, max: 5000 }).withMessage('Content must be at least 3 characters'),
    body('category').optional({ nullable: true, checkFalsy: true }).trim().isIn(['general', 'health', 'art', 'support', 'announcement']).withMessage('Invalid category'),
    body('tags').optional({ nullable: true, checkFalsy: true }),
  ],
  async (req, res) => {
    console.log('[API] POST /api/forum/threads - Request body:', {
      title: req.body.title?.substring(0, 50),
      content: req.body.content?.substring(0, 50),
      category: req.body.category,
      hasTags: !!req.body.tags
    });
    
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('[API] Validation errors:', JSON.stringify(errors.array(), null, 2));
      console.log('[API] Request body received:', {
        titleLength: req.body.title?.length,
        contentLength: req.body.content?.length,
        category: req.body.category,
        title: req.body.title,
        content: req.body.content?.substring(0, 100)
      });
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array(),
        received: {
          titleLength: req.body.title?.length,
          contentLength: req.body.content?.length,
          category: req.body.category
        }
      });
    }

    try {
      // Get and validate input
      let { title, content, category = 'general', tags } = req.body;
      
      // Trim and validate
      title = title?.trim();
      content = content?.trim();
      category = category?.trim() || 'general';
      
      // Additional validation
      if (!title || title.length < 3) {
        return res.status(400).json({
          success: false,
          message: 'Title must be at least 3 characters',
          received: { titleLength: title?.length }
        });
      }
      
      if (!content || content.length < 3) {
        return res.status(400).json({
          success: false,
          message: 'Content must be at least 3 characters',
          received: { contentLength: content?.length }
        });
      }
      
      if (title.length > 200) {
        return res.status(400).json({
          success: false,
          message: 'Title must be at most 200 characters',
          received: { titleLength: title.length }
        });
      }
      
      if (content.length > 5000) {
        return res.status(400).json({
          success: false,
          message: 'Content must be at most 5000 characters',
          received: { contentLength: content.length }
        });
      }
      
      // Validate category
      const validCategories = ['general', 'health', 'art', 'support', 'announcement'];
      if (!validCategories.includes(category)) {
        console.log('[API] Invalid category, defaulting to general. Received:', category);
        category = 'general';
      }
      
      console.log('[API] Creating thread with category:', category, 'title length:', title.length, 'content length:', content.length);
      
      // Get category_id from category code
      const [categories] = await db.query(
        'SELECT category_id FROM forum_categories WHERE category_code = ? AND is_active = true',
        [category]
      );
      
      if (categories.length === 0) {
        console.log('[API] Category not found, trying to get default general category');
        // Try to get any active category as fallback
        const [fallbackCategories] = await db.query(
          'SELECT category_id FROM forum_categories WHERE is_active = true LIMIT 1'
        );
        
        if (fallbackCategories.length === 0) {
          return res.status(400).json({
            success: false,
            message: 'No active categories found. Please contact administrator.'
          });
        }
        
        console.log('[API] Using fallback category:', fallbackCategories[0].category_id);
        var category_id = fallbackCategories[0].category_id;
      } else {
        var category_id = categories[0].category_id;
      }
      
      // Create post - any authenticated user (patient) can create
      const userId = req.user.user_id;
      const userEmail = req.user.email;
      
      // Get patient_id if not anonymous
      let patientId = null;
      const is_anonymous = req.body.is_anonymous !== false; // Default to true
      if (!is_anonymous) {
        patientId = await getPatientId(userId, userEmail);
      }
      
      const postId = uuidv4();
      
      // Create the post with status 'pending' - admin will approve to 'approved' (visible as 'posted') or reject to 'rejected' (visible as 'decline')
      // Note: Database uses 'approved'/'rejected', but we map them to 'posted'/'decline' in responses
      await db.query(`
        INSERT INTO forum_posts (
          post_id, patient_id, category_id, title, content, 
          is_anonymous, status, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 'pending', NOW(), NOW())
      `, [postId, patientId, category_id, title, content, is_anonymous]);
      
      // Log audit entry
      await logAudit({
        user_id: userId,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'CREATE',
        module: 'Forum',
        entity_type: 'forum_post',
        entity_id: postId,
        record_id: postId,
        new_value: {
          title: title.substring(0, 100),
          category_id,
          is_anonymous
        },
        change_summary: `New forum post created: ${title.substring(0, 50)}...`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });
      
      res.status(201).json({
        success: true,
        message: 'Thread created successfully and is pending moderation',
        threadId: postId
      });
    } catch (error) {
      console.error('[API] Error creating thread:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to create thread',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// Legacy endpoint: POST /api/forum/threads/:threadId/posts (for backward compatibility)
router.post('/threads/:threadId/posts', 
  authenticateToken,
  async (req, res) => {
    try {
      const { threadId } = req.params;
      
      const { parentPostId } = req.body;
      const content = (req.body.content || '').trim();
      
      // Minimal validation - just check content exists
      if (!content || content.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Comment cannot be empty'
        });
      }
      const userId = req.user.user_id;
      const userEmail = req.user.email;
      
      // Verify post exists and is approved (status = 'approved' in DB, shown as 'posted' to users)
      const [postCheck] = await db.query(`
        SELECT post_id, is_locked, status FROM forum_posts 
        WHERE post_id = ? AND status = 'approved'
      `, [threadId]);
      
      if (postCheck.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Post not found or not approved'
        });
      }
      
      if (postCheck[0].is_locked) {
        return res.status(403).json({
          success: false,
          message: 'Post is locked and cannot receive replies'
        });
      }
      
      // Get patient_id if not anonymous
      let patientId = null;
      const is_anonymous = req.body.is_anonymous !== false; // Default to true
      if (!is_anonymous) {
        patientId = await getPatientId(userId, userEmail);
      }
      
      const replyId = uuidv4();
      
      // Create the reply with status 'approved' so it's visible immediately (like Facebook comments)
      await db.query(`
        INSERT INTO forum_replies (
          reply_id, post_id, patient_id, content, is_anonymous, status, created_at
        )
        VALUES (?, ?, ?, ?, ?, 'approved', NOW())
      `, [replyId, threadId, patientId, content, is_anonymous]);
      
      // Update reply count
      await db.query(`
        UPDATE forum_posts SET reply_count = reply_count + 1, updated_at = NOW() WHERE post_id = ?
      `, [threadId]);
      
      // Log audit entry
      await logAudit({
        user_id: userId,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'CREATE',
        module: 'Forum',
        entity_type: 'forum_reply',
        entity_id: replyId,
        record_id: replyId,
        new_value: {
          post_id: threadId,
          content: content.substring(0, 100) + '...',
          is_anonymous
        },
        change_summary: `New reply added to post ${threadId}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });
      
      res.status(201).json({
        success: true,
        message: 'Post added successfully and is pending moderation',
        postId: replyId
      });
    } catch (error) {
      console.error('[API] Error adding post:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to add post',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// POST /api/forum/posts/:postId/reactions - Add or remove a reaction
router.post('/posts/:postId/reactions', 
  authenticateToken,
  async (req, res) => {
    try {
      const { postId } = req.params;
      const { reactionType } = req.body;
      const userId = req.user.user_id;
      
      // Validate reaction type
      if (!reactionType || !['like', 'love'].includes(reactionType)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid reaction type. Must be "like" or "love"'
        });
      }
      
      // Check if forum_reactions table exists
      const [tables] = await db.query(`
        SELECT TABLE_NAME 
        FROM information_schema.TABLES 
        WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = 'forum_reactions'
      `);
      
      if (tables.length === 0) {
        // Table doesn't exist, return success but don't store
        return res.json({
          success: true,
          message: 'Reaction updated successfully',
          action: 'added'
        });
      }
      
      // Check if user already reacted to this post
      const [existingReactions] = await db.query(`
        SELECT reaction_id, reaction_type 
        FROM forum_reactions 
        WHERE post_id = ? AND user_id = ?
      `, [postId, userId]);
      
      let action = 'added';
      
      if (existingReactions.length > 0) {
        const existing = existingReactions[0];
        
        // If same reaction type, remove it (toggle off)
        if (existing.reaction_type === reactionType) {
          await db.query(`
            DELETE FROM forum_reactions 
            WHERE reaction_id = ?
          `, [existing.reaction_id]);
          action = 'removed';
        } else {
          // Different reaction type, update it
          await db.query(`
            UPDATE forum_reactions 
            SET reaction_type = ?, reacted_at = NOW() 
            WHERE reaction_id = ?
          `, [reactionType, existing.reaction_id]);
          action = 'updated';
        }
      } else {
        // No existing reaction, add new one
        const reactionId = uuidv4();
        await db.query(`
          INSERT INTO forum_reactions (reaction_id, post_id, user_id, reaction_type, reacted_at)
          VALUES (?, ?, ?, ?, NOW())
        `, [reactionId, postId, userId, reactionType]);
        action = 'added';
      }
      
      res.json({
        success: true,
        message: 'Reaction updated successfully',
        action: action
      });
    } catch (error) {
      console.error('[API] Error updating reaction:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to update reaction',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// ==================== ADMIN MODERATION ENDPOINTS ====================

// PUT /api/forum/posts/:postId/approve - Approve a pending post (Admin only)
router.put('/posts/:postId/approve', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const { postId } = req.params;
    console.log(`[API] Approving post ${postId} by admin ${req.user.user_id}`);

    // Check if post exists
    const [posts] = await db.query(
      'SELECT post_id, status FROM forum_posts WHERE post_id = ?',
      [postId]
    );

    if (posts.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    // Update post status to 'approved' (database value) - appears on forum as 'posted'
    await db.query(
      'UPDATE forum_posts SET status = ?, updated_at = NOW() WHERE post_id = ?',
      ['approved', postId]
    );

    // Log audit entry
    await logAudit({
      user_id: req.user.user_id,
      user_name: req.user.full_name || req.user.username,
      user_role: req.user.role,
      action: 'UPDATE',
      module: 'Forum',
      entity_type: 'forum_post',
      entity_id: postId,
      record_id: postId,
      new_value: { status: 'approved' },
      change_summary: `Post ${postId} approved by admin - now visible on forum`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: 'Post approved successfully - now visible on forum'
    });
  } catch (error) {
    console.error('[API] Error approving post:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to approve post',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// PUT /api/forum/posts/:postId/reject - Reject a pending post (Admin only)
router.put('/posts/:postId/reject', 
  authenticateToken,
  [
    body('reason').optional().trim().isLength({ max: 500 }),
  ],
  async (req, res) => {
    try {
      // Check if user is admin
      if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({
          success: false,
          message: 'Admin access required'
        });
      }

      const { postId } = req.params;
      const { reason } = req.body;
      console.log(`[API] Rejecting post ${postId} by admin ${req.user.user_id}`);

      // Check if post exists
      const [posts] = await db.query(
        'SELECT post_id, status FROM forum_posts WHERE post_id = ?',
        [postId]
      );

      if (posts.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Post not found'
        });
      }

      // Update post status to 'rejected' (database value) - appears as 'decline', doesn't show on forum
      await db.query(
        'UPDATE forum_posts SET status = ?, updated_at = NOW() WHERE post_id = ?',
        ['rejected', postId]
      );

      // Log audit entry
      await logAudit({
        user_id: req.user.user_id,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'UPDATE',
        module: 'Forum',
        entity_type: 'forum_post',
        entity_id: postId,
        record_id: postId,
        new_value: { status: 'rejected', reason },
        change_summary: `Post ${postId} rejected by admin${reason ? ': ' + reason : ''}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });

      res.json({
        success: true,
        message: 'Post rejected successfully'
      });
    } catch (error) {
      console.error('[API] Error rejecting post:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to reject post',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// PUT /api/forum/replies/:replyId/approve - Approve a pending reply (Admin only)
router.put('/replies/:replyId/approve', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const { replyId } = req.params;
    console.log(`[API] Approving reply ${replyId} by admin ${req.user.user_id}`);

    // Check if reply exists
    const [replies] = await db.query(
      'SELECT reply_id, post_id, status FROM forum_replies WHERE reply_id = ?',
      [replyId]
    );

    if (replies.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Reply not found'
      });
    }

    // Update reply status to 'approved' (database value) - appears on forum
    await db.query(
      'UPDATE forum_replies SET status = ? WHERE reply_id = ?',
      ['approved', replyId]
    );

    // Log audit entry
    await logAudit({
      user_id: req.user.user_id,
      user_name: req.user.full_name || req.user.username,
      user_role: req.user.role,
      action: 'UPDATE',
      module: 'Forum',
      entity_type: 'forum_reply',
      entity_id: replyId,
      record_id: replyId,
      new_value: { status: 'approved' },
      change_summary: `Reply ${replyId} approved by admin - now visible`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: 'Reply approved successfully'
    });
  } catch (error) {
    console.error('[API] Error approving reply:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to approve reply',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// PUT /api/forum/replies/:replyId/reject - Reject a pending reply (Admin only)
router.put('/replies/:replyId/reject', 
  authenticateToken,
  [
    body('reason').optional().trim().isLength({ max: 500 }),
  ],
  async (req, res) => {
    try {
      // Check if user is admin
      if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({
          success: false,
          message: 'Admin access required'
        });
      }

      const { replyId } = req.params;
      const { reason } = req.body;
      console.log(`[API] Rejecting reply ${replyId} by admin ${req.user.user_id}`);

      // Check if reply exists
      const [replies] = await db.query(
        'SELECT reply_id, status FROM forum_replies WHERE reply_id = ?',
        [replyId]
      );

      if (replies.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Reply not found'
        });
      }

      // Update reply status to 'rejected' (database value) - doesn't appear on forum
      await db.query(
        'UPDATE forum_replies SET status = ? WHERE reply_id = ?',
        ['rejected', replyId]
      );

      // Log audit entry
      await logAudit({
        user_id: req.user.user_id,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'UPDATE',
        module: 'Forum',
        entity_type: 'forum_reply',
        entity_id: replyId,
        record_id: replyId,
        new_value: { status: 'rejected', reason },
        change_summary: `Reply ${replyId} declined by admin - will not appear on forum${reason ? ': ' + reason : ''}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });

      res.json({
        success: true,
        message: 'Reply rejected successfully'
      });
    } catch (error) {
      console.error('[API] Error rejecting reply:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to reject reply',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// ==================== POST MANAGEMENT ENDPOINTS ====================

// PUT /api/forum/posts/:postId - Update a post
router.put('/posts/:postId',
  authenticateToken,
  [
    body('title').optional().trim().isLength({ min: 3, max: 200 }),
    body('content').optional().trim().isLength({ min: 3, max: 5000 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    try {
      const { postId } = req.params;
      const { title, content } = req.body;
      const userId = req.user.user_id;

      // Check if post exists and user has permission
      const [posts] = await db.query(`
        SELECT p.*, pat.created_by as patient_created_by
        FROM forum_posts p
        LEFT JOIN patients pat ON p.patient_id = pat.patient_id
        WHERE p.post_id = ?
      `, [postId]);

      if (posts.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Post not found'
        });
      }

      const post = posts[0];
      const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';
      const isOwner = post.patient_id && post.patient_created_by === userId;

      // Only admin or post owner can update
      if (!isAdmin && !isOwner) {
        return res.status(403).json({
          success: false,
          message: 'You do not have permission to update this post'
        });
      }

      // Build update query
      const updates = [];
      const params = [];

      if (title) {
        updates.push('title = ?');
        params.push(title);
      }
      if (content) {
        updates.push('content = ?');
        params.push(content);
      }

      if (updates.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No fields to update'
        });
      }

      updates.push('updated_at = NOW()');
      params.push(postId);

      await db.query(
        `UPDATE forum_posts SET ${updates.join(', ')} WHERE post_id = ?`,
        params
      );

      // Log audit entry
      await logAudit({
        user_id: userId,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'UPDATE',
        module: 'Forum',
        entity_type: 'forum_post',
        entity_id: postId,
        record_id: postId,
        new_value: { title, content: content ? content.substring(0, 100) + '...' : undefined },
        change_summary: `Post ${postId} updated`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });

      res.json({
        success: true,
        message: 'Post updated successfully'
      });
    } catch (error) {
      console.error('[API] Error updating post:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to update post',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// DELETE /api/forum/posts/:postId - Delete a post
router.delete('/posts/:postId', authenticateToken, async (req, res) => {
  try {
    const { postId } = req.params;
    const userId = req.user.user_id;

    // Check if post exists and user has permission
    const [posts] = await db.query(`
      SELECT p.*, pat.created_by as patient_created_by
      FROM forum_posts p
      LEFT JOIN patients pat ON p.patient_id = pat.patient_id
      WHERE p.post_id = ?
    `, [postId]);

    if (posts.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    const post = posts[0];
    const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';
    const isOwner = post.patient_id && post.patient_created_by === userId;

    // Only admin or post owner can delete
    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to delete this post'
      });
    }

    // Delete post (cascade will handle replies)
    await db.query('DELETE FROM forum_posts WHERE post_id = ?', [postId]);

    // Log audit entry
    await logAudit({
      user_id: userId,
      user_name: req.user.full_name || req.user.username,
      user_role: req.user.role,
      action: 'DELETE',
      module: 'Forum',
      entity_type: 'forum_post',
      entity_id: postId,
      record_id: postId,
      old_value: {
        title: post.title,
        content: post.content ? post.content.substring(0, 100) + '...' : ''
      },
      change_summary: `Post ${postId} deleted`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: 'Post deleted successfully'
    });
  } catch (error) {
    console.error('[API] Error deleting post:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to delete post',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// PUT /api/forum/posts/:postId/pin - Pin/unpin a post (Admin only)
router.put('/posts/:postId/pin', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const { postId } = req.params;
    const { is_pinned } = req.body;

    // Check if post exists
    const [posts] = await db.query(
      'SELECT post_id, is_pinned FROM forum_posts WHERE post_id = ?',
      [postId]
    );

    if (posts.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    // Update pin status
    await db.query(
      'UPDATE forum_posts SET is_pinned = ?, updated_at = NOW() WHERE post_id = ?',
      [is_pinned ? 1 : 0, postId]
    );

    // Log audit entry
    await logAudit({
      user_id: req.user.user_id,
      user_name: req.user.full_name || req.user.username,
      user_role: req.user.role,
      action: 'UPDATE',
      module: 'Forum',
      entity_type: 'forum_post',
      entity_id: postId,
      record_id: postId,
      new_value: { is_pinned: is_pinned ? true : false },
      change_summary: `Post ${postId} ${is_pinned ? 'pinned' : 'unpinned'}`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: `Post ${is_pinned ? 'pinned' : 'unpinned'} successfully`
    });
  } catch (error) {
    console.error('[API] Error pinning/unpinning post:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to update pin status',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// PUT /api/forum/posts/:postId/lock - Lock/unlock a post (Admin only)
router.put('/posts/:postId/lock', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const { postId } = req.params;
    const { is_locked } = req.body;

    // Check if post exists
    const [posts] = await db.query(
      'SELECT post_id, is_locked FROM forum_posts WHERE post_id = ?',
      [postId]
    );

    if (posts.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    // Update lock status
    await db.query(
      'UPDATE forum_posts SET is_locked = ?, updated_at = NOW() WHERE post_id = ?',
      [is_locked ? 1 : 0, postId]
    );

    // Log audit entry
    await logAudit({
      user_id: req.user.user_id,
      user_name: req.user.full_name || req.user.username,
      user_role: req.user.role,
      action: 'UPDATE',
      module: 'Forum',
      entity_type: 'forum_post',
      entity_id: postId,
      record_id: postId,
      new_value: { is_locked: is_locked ? true : false },
      change_summary: `Post ${postId} ${is_locked ? 'locked' : 'unlocked'}`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: `Post ${is_locked ? 'locked' : 'unlocked'} successfully`
    });
  } catch (error) {
    console.error('[API] Error locking/unlocking post:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to update lock status',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// ==================== REPLY MANAGEMENT ENDPOINTS ====================

// PUT /api/forum/replies/:replyId - Update a reply
router.put('/replies/:replyId',
  authenticateToken,
  [
    body('content').trim().isLength({ min: 1, max: 2000 }).withMessage('Content must be 1-2000 characters'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    try {
      const { replyId } = req.params;
      const { content } = req.body;
      const userId = req.user.user_id;

      // Check if reply exists and user has permission
      const [replies] = await db.query(`
        SELECT r.*, pat.created_by as patient_created_by
        FROM forum_replies r
        LEFT JOIN patients pat ON r.patient_id = pat.patient_id
        WHERE r.reply_id = ?
      `, [replyId]);

      if (replies.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Reply not found'
        });
      }

      const reply = replies[0];
      const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';
      const isOwner = reply.patient_id && reply.patient_created_by === userId;

      // Only admin or reply owner can update
      if (!isAdmin && !isOwner) {
        return res.status(403).json({
          success: false,
          message: 'You do not have permission to update this reply'
        });
      }

      // Update reply
      await db.query(
        'UPDATE forum_replies SET content = ? WHERE reply_id = ?',
        [content, replyId]
      );

      // Log audit entry
      await logAudit({
        user_id: userId,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'UPDATE',
        module: 'Forum',
        entity_type: 'forum_reply',
        entity_id: replyId,
        record_id: replyId,
        new_value: { content: content.substring(0, 100) + '...' },
        change_summary: `Reply ${replyId} updated`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });

      res.json({
        success: true,
        message: 'Reply updated successfully'
      });
    } catch (error) {
      console.error('[API] Error updating reply:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to update reply',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// DELETE /api/forum/replies/:replyId - Delete a reply
router.delete('/replies/:replyId', authenticateToken, async (req, res) => {
  try {
    const { replyId } = req.params;
    const userId = req.user.user_id;

    // Check if reply exists and user has permission
    const [replies] = await db.query(`
      SELECT r.*, pat.created_by as patient_created_by, r.post_id
      FROM forum_replies r
      LEFT JOIN patients pat ON r.patient_id = pat.patient_id
      WHERE r.reply_id = ?
    `, [replyId]);

    if (replies.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Reply not found'
      });
    }

    const reply = replies[0];
    const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';
    const isOwner = reply.patient_id && reply.patient_created_by === userId;

    // Only admin or reply owner can delete
    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to delete this reply'
      });
    }

    // Delete reply
    await db.query('DELETE FROM forum_replies WHERE reply_id = ?', [replyId]);

    // Update reply count on post
    await db.query(`
      UPDATE forum_posts 
      SET reply_count = GREATEST(0, reply_count - 1), updated_at = NOW() 
      WHERE post_id = ?
    `, [reply.post_id]);

    // Log audit entry
    await logAudit({
      user_id: userId,
      user_name: req.user.full_name || req.user.username,
      user_role: req.user.role,
      action: 'DELETE',
      module: 'Forum',
      entity_type: 'forum_reply',
      entity_id: replyId,
      record_id: replyId,
      old_value: {
        content: reply.content ? reply.content.substring(0, 100) + '...' : ''
      },
      change_summary: `Reply ${replyId} deleted`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: 'Reply deleted successfully'
    });
  } catch (error) {
    console.error('[API] Error deleting reply:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to delete reply',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// ==================== CATEGORY MANAGEMENT ENDPOINTS (Admin) ====================

// POST /api/forum/categories - Create a new category (Admin only)
router.post('/categories',
  authenticateToken,
  [
    body('category_name').trim().isLength({ min: 3, max: 100 }).withMessage('Category name must be 3-100 characters'),
    body('category_code').trim().isLength({ min: 2, max: 50 }).withMessage('Category code must be 2-50 characters'),
    body('description').optional().trim().isLength({ max: 500 }),
    body('icon').optional().trim().isLength({ max: 10 }),
  ],
  async (req, res) => {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    try {
      const { category_name, category_code, description, icon } = req.body;
      const categoryId = uuidv4();

      // Check if category_code already exists
      const [existing] = await db.query(
        'SELECT category_id FROM forum_categories WHERE category_code = ?',
        [category_code]
      );

      if (existing.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Category code already exists'
        });
      }

      // Create category
      await db.query(`
        INSERT INTO forum_categories (category_id, category_name, category_code, description, icon, is_active, created_at)
        VALUES (?, ?, ?, ?, ?, 1, NOW())
      `, [categoryId, category_name, category_code, description || null, icon || null]);

      // Log audit entry
      await logAudit({
        user_id: req.user.user_id,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'CREATE',
        module: 'Forum',
        entity_type: 'forum_category',
        entity_id: categoryId,
        record_id: category_code,
        new_value: { category_name, category_code, description, icon },
        change_summary: `New category created: ${category_name}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });

      res.status(201).json({
        success: true,
        message: 'Category created successfully',
        category_id: categoryId
      });
    } catch (error) {
      console.error('[API] Error creating category:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to create category',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// PUT /api/forum/categories/:categoryId - Update a category (Admin only)
router.put('/categories/:categoryId',
  authenticateToken,
  [
    body('category_name').optional().trim().isLength({ min: 3, max: 100 }),
    body('description').optional().trim().isLength({ max: 500 }),
    body('icon').optional().trim().isLength({ max: 10 }),
    body('is_active').optional().isBoolean(),
  ],
  async (req, res) => {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    try {
      const { categoryId } = req.params;
      const { category_name, description, icon, is_active } = req.body;

      // Check if category exists
      const [categories] = await db.query(
        'SELECT * FROM forum_categories WHERE category_id = ?',
        [categoryId]
      );

      if (categories.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Category not found'
        });
      }

      // Build update query
      const updates = [];
      const params = [];

      if (category_name) {
        updates.push('category_name = ?');
        params.push(category_name);
      }
      if (description !== undefined) {
        updates.push('description = ?');
        params.push(description);
      }
      if (icon !== undefined) {
        updates.push('icon = ?');
        params.push(icon);
      }
      if (is_active !== undefined) {
        updates.push('is_active = ?');
        params.push(is_active ? 1 : 0);
      }

      if (updates.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No fields to update'
        });
      }

      params.push(categoryId);

      await db.query(
        `UPDATE forum_categories SET ${updates.join(', ')} WHERE category_id = ?`,
        params
      );

      // Log audit entry
      await logAudit({
        user_id: req.user.user_id,
        user_name: req.user.full_name || req.user.username,
        user_role: req.user.role,
        action: 'UPDATE',
        module: 'Forum',
        entity_type: 'forum_category',
        entity_id: categoryId,
        record_id: categories[0].category_code,
        new_value: { category_name, description, icon, is_active },
        change_summary: `Category ${categoryId} updated`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });

      res.json({
        success: true,
        message: 'Category updated successfully'
      });
    } catch (error) {
      console.error('[API] Error updating category:', error.message);
      res.status(500).json({
        success: false,
        message: 'Failed to update category',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

// DELETE /api/forum/categories/:categoryId - Delete a category (Admin only)
router.delete('/categories/:categoryId', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const { categoryId } = req.params;

    // Check if category exists
    const [categories] = await db.query(
      'SELECT * FROM forum_categories WHERE category_id = ?',
      [categoryId]
    );

    if (categories.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Check if category has posts
    const [posts] = await db.query(
      'SELECT COUNT(*) as count FROM forum_posts WHERE category_id = ?',
      [categoryId]
    );

    if (posts[0].count > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete category with existing posts. Deactivate it instead.'
      });
    }

    // Delete category
    await db.query('DELETE FROM forum_categories WHERE category_id = ?', [categoryId]);

    // Log audit entry
    await logAudit({
      user_id: req.user.user_id,
      user_name: req.user.full_name || req.user.username,
      user_role: req.user.role,
      action: 'DELETE',
      module: 'Forum',
      entity_type: 'forum_category',
      entity_id: categoryId,
      record_id: categories[0].category_code,
      old_value: {
        category_name: categories[0].category_name,
        category_code: categories[0].category_code
      },
      change_summary: `Category ${categoryId} deleted`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: 'Category deleted successfully'
    });
  } catch (error) {
    console.error('[API] Error deleting category:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to delete category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// GET /api/forum/pending - Get pending posts and replies for moderation (Admin only)
router.get('/pending', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const [pendingPosts] = await db.query(`
      SELECT 
        p.post_id,
        p.title,
        p.content,
        p.created_at,
        c.category_name,
        CASE 
          WHEN p.is_anonymous = true THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username)
        END as author_name
      FROM forum_posts p
      INNER JOIN forum_categories c ON p.category_id = c.category_id
      LEFT JOIN patients pat ON p.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE p.status = 'pending'
      ORDER BY p.created_at DESC
    `);

    const [pendingReplies] = await db.query(`
      SELECT 
        r.reply_id,
        r.content,
        r.created_at,
        p.title as post_title,
        p.post_id,
        CASE 
          WHEN r.is_anonymous = true THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username)
        END as author_name
      FROM forum_replies r
      INNER JOIN forum_posts p ON r.post_id = p.post_id
      LEFT JOIN patients pat ON r.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE r.status = 'pending'
      ORDER BY r.created_at DESC
    `);

    res.json({
      success: true,
      pending_posts: pendingPosts,
      pending_replies: pendingReplies
    });
  } catch (error) {
    console.error('[API] Error fetching pending items:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending items',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

export default router;

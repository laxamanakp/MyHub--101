// Simplified thread details endpoint aligned with Module 12
// This is a reference implementation

import { db } from '../db.js';
import { authenticateToken } from './auth.js';

export const getThreadDetailsSimple = async (req, res) => {
  try {
    const { threadId } = req.params;
    const isUserAdmin = req.user && (req.user.role === 'admin' || req.user.role === 'super_admin');
    
    // Simple query aligned with Module 12 structure
    const query = `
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
          ELSE u.profile_image
        END as profile_image,
        pat.created_by as author_id
      FROM forum_posts p
      LEFT JOIN forum_categories c ON p.category_id = c.category_id
      LEFT JOIN patients pat ON p.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE p.post_id = ?
      ${isUserAdmin ? '' : "AND COALESCE(p.status, 'approved') = 'approved'"}
    `;
    
    const [postDetails] = await db.query(query, [threadId]);
    
    if (postDetails.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Thread not found'
      });
    }
    
    const post = postDetails[0];
    
    // Get replies
    const replyQuery = `
      SELECT 
        r.reply_id,
        r.content,
        COALESCE(r.is_anonymous, 1) as is_anonymous,
        COALESCE(r.status, 'pending') as status,
        r.created_at,
        CASE 
          WHEN COALESCE(r.is_anonymous, 1) = 1 THEN 'Anonymous User'
          WHEN r.patient_id IS NULL THEN 'Anonymous User'
          ELSE COALESCE(CONCAT(pat.first_name, ' ', pat.last_name), u.full_name, u.username, 'Anonymous User')
        END as author_name,
        CASE 
          WHEN COALESCE(r.is_anonymous, 1) = 1 THEN NULL
          WHEN r.patient_id IS NULL THEN NULL
          ELSE u.profile_image
        END as author_image
      FROM forum_replies r
      LEFT JOIN patients pat ON r.patient_id = pat.patient_id
      LEFT JOIN users u ON pat.created_by = u.user_id
      WHERE r.post_id = ?
      ${isUserAdmin ? "AND COALESCE(r.status, 'approved') IN ('pending', 'approved')" : "AND COALESCE(r.status, 'approved') = 'approved'"}
      ORDER BY r.created_at ASC
    `;
    
    const [replies] = await db.query(replyQuery, [threadId]);
    
    // Update view count
    try {
      await db.query(`
        UPDATE forum_posts SET view_count = COALESCE(view_count, 0) + 1 WHERE post_id = ?
      `, [threadId]);
    } catch (err) {
      // Ignore view count update errors
    }
    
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
        username: post.username || 'Anonymous User',
        full_name: post.full_name || 'Anonymous User',
        profile_image: post.profile_image || null,
        is_pinned: post.is_pinned || 0,
        is_locked: post.is_locked || 0,
        status: post.status || 'pending',
        author_id: post.author_id || null,
        reply_count: post.reply_count || 0,
        view_count: post.view_count || 0,
        is_anonymous: post.is_anonymous || 1
      },
      posts: replies.map(reply => ({
        post_id: reply.reply_id,
        reply_id: reply.reply_id,
        content: reply.content || '',
        created_at: reply.created_at,
        username: reply.author_name || 'Anonymous User',
        full_name: reply.author_name || 'Anonymous User',
        profile_image: reply.author_image || null,
        is_anonymous: reply.is_anonymous || 1
      }))
    });
  } catch (error) {
    console.error('[API] Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch thread',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};


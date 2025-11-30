import { db } from './db.js';

async function checkForumStructure() {
  try {
    console.log('🔍 Checking Forum Database Structure (Module 12)...\n');
    
    // Check forum_posts table
    console.log('📋 Checking forum_posts table...');
    const [postColumns] = await db.query(`
      SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_TYPE
      FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() 
      AND TABLE_NAME = 'forum_posts'
      ORDER BY ORDINAL_POSITION
    `);
    
    console.log(`Found ${postColumns.length} columns in forum_posts:`);
    const requiredColumns = [
      'post_id', 'patient_id', 'category_id', 'title', 'content',
      'is_anonymous', 'reply_count', 'view_count', 'is_pinned',
      'is_locked', 'status', 'created_at', 'updated_at'
    ];
    
    const existingColumns = postColumns.map(col => col.COLUMN_NAME);
    console.log('\nRequired columns (Module 12):');
    requiredColumns.forEach(col => {
      const exists = existingColumns.includes(col);
      const column = postColumns.find(c => c.COLUMN_NAME === col);
      if (exists && column) {
        console.log(`  ✅ ${col} - ${column.COLUMN_TYPE} (Default: ${column.COLUMN_DEFAULT || 'NULL'})`);
      } else {
        console.log(`  ❌ ${col} - MISSING`);
      }
    });
    
    // Check status column values
    const statusColumn = postColumns.find(col => col.COLUMN_NAME === 'status');
    if (statusColumn) {
      console.log(`\n📊 Status column type: ${statusColumn.COLUMN_TYPE}`);
      console.log(`   Default value: ${statusColumn.COLUMN_DEFAULT || 'NULL'}`);
      
      // Check actual status values in database
      const [statusCounts] = await db.query(`
        SELECT status, COUNT(*) as count
        FROM forum_posts
        GROUP BY status
      `);
      
      console.log('\n📈 Current post status distribution:');
      statusCounts.forEach(row => {
        console.log(`   ${row.status || 'NULL'}: ${row.count} posts`);
      });
    }
    
    // Check forum_replies table
    console.log('\n\n📋 Checking forum_replies table...');
    const [replyColumns] = await db.query(`
      SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_TYPE
      FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() 
      AND TABLE_NAME = 'forum_replies'
      ORDER BY ORDINAL_POSITION
    `);
    
    console.log(`Found ${replyColumns.length} columns in forum_replies:`);
    const requiredReplyColumns = [
      'reply_id', 'post_id', 'patient_id', 'content',
      'is_anonymous', 'status', 'created_at'
    ];
    
    const existingReplyColumns = replyColumns.map(col => col.COLUMN_NAME);
    console.log('\nRequired columns (Module 12):');
    requiredReplyColumns.forEach(col => {
      const exists = existingReplyColumns.includes(col);
      const column = replyColumns.find(c => c.COLUMN_NAME === col);
      if (exists && column) {
        console.log(`  ✅ ${col} - ${column.COLUMN_TYPE} (Default: ${column.COLUMN_DEFAULT || 'NULL'})`);
      } else {
        console.log(`  ❌ ${col} - MISSING`);
      }
    });
    
    // Check forum_categories table
    console.log('\n\n📋 Checking forum_categories table...');
    const [categoryColumns] = await db.query(`
      SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_TYPE
      FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() 
      AND TABLE_NAME = 'forum_categories'
      ORDER BY ORDINAL_POSITION
    `);
    
    if (categoryColumns.length > 0) {
      console.log(`Found ${categoryColumns.length} columns in forum_categories`);
      const [categories] = await db.query(`SELECT * FROM forum_categories WHERE is_active = true`);
      console.log(`\n📂 Active categories: ${categories.length}`);
      categories.forEach(cat => {
        console.log(`   ${cat.icon || ''} ${cat.category_name} (${cat.category_code})`);
      });
    } else {
      console.log('  ❌ forum_categories table not found');
    }
    
    // Summary
    console.log('\n\n📝 Summary:');
    const missingPostCols = requiredColumns.filter(col => !existingColumns.includes(col));
    const missingReplyCols = requiredReplyColumns.filter(col => !existingReplyColumns.includes(col));
    
    if (missingPostCols.length === 0 && missingReplyCols.length === 0) {
      console.log('  ✅ All required columns are present!');
    } else {
      console.log('  ⚠️  Missing columns:');
      if (missingPostCols.length > 0) {
        console.log(`     forum_posts: ${missingPostCols.join(', ')}`);
      }
      if (missingReplyCols.length > 0) {
        console.log(`     forum_replies: ${missingReplyCols.join(', ')}`);
      }
      console.log('\n  💡 Run module12_database_migration.sql to add missing columns');
    }
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error checking database structure:', error);
    process.exit(1);
  }
}

checkForumStructure();


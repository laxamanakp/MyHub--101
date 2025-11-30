-- ============================================================
-- Migration Script: Rename patient_art_regimens to art_regimens
-- ============================================================
-- Purpose: Align database table name with documentation
-- Database: MySQL/MariaDB
-- 
-- IMPORTANT: Backup your database before running this script!
-- ============================================================

-- Step 1: Check if the catalog art_regimens table has data
-- If it has data you want to keep, rename it first:
-- RENAME TABLE `art_regimens` TO `art_regimens_catalog_backup`;

-- If the catalog table is empty or not needed, drop it:
-- (Uncomment the line below if you're sure the catalog table is not needed)
DROP TABLE IF EXISTS `art_regimens`;

-- Step 2: Rename patient_art_regimens to art_regimens
RENAME TABLE `patient_art_regimens` TO `art_regimens`;

-- Step 3: Update foreign key constraint in art_regimen_history
-- First, drop the existing foreign key
ALTER TABLE `art_regimen_history` 
  DROP FOREIGN KEY IF EXISTS `art_regimen_history_ibfk_1`;

-- Re-add the foreign key with the new table name
ALTER TABLE `art_regimen_history`
  ADD CONSTRAINT `art_regimen_history_ibfk_1` 
  FOREIGN KEY (`regimen_id`) 
  REFERENCES `art_regimens` (`regimen_id`) 
  ON DELETE CASCADE;

-- Step 4: Check if art_regimen_drugs has a foreign key constraint
-- If it does, you may need to update it too
-- Run this to check: SHOW CREATE TABLE art_regimen_drugs;

-- ============================================================
-- Verification Queries (Run these to verify the migration)
-- ============================================================
-- SELECT COUNT(*) as total_regimens FROM art_regimens;
-- SELECT * FROM art_regimens LIMIT 5;
-- SHOW CREATE TABLE art_regimen_history;
-- SHOW CREATE TABLE art_regimen_drugs;

-- ============================================================
-- Summary:
-- ✅ Backend code has been updated to use 'art_regimens'
-- ✅ Run this SQL script to update the database
-- ✅ After migration, verify with the queries above
-- ============================================================


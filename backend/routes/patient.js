import express from 'express';
import { db } from '../db.js';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { authenticateToken } from './auth.js';
import { logAudit, getUserInfoForAudit, getClientIp } from '../utils/auditLogger.js';

const router = express.Router();

// GET /api/patients - Get all patients (for staff only)
router.get('/', authenticateToken, async (req, res) => {
  try {
    if (
      !['admin', 'physician', 'nurse', 'case_manager', 'lab_personnel'].includes(req.user.role)
    ) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const { search, sex, status = 'active' } = req.query;

    let query = `
      SELECT p.*, f.facility_name, u.username 
      FROM patients p
      LEFT JOIN facilities f ON p.facility_id = f.facility_id
      LEFT JOIN users u ON p.created_by = u.user_id
      WHERE p.status = ?
    `;

    const params = [status];

    if (search) {
      query += ` AND (
        CONCAT(p.first_name, ' ', p.last_name) LIKE ? OR
        p.uic LIKE ? OR
        p.contact_phone LIKE ? OR
        p.email LIKE ?
      )`;
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm, searchTerm);
    }

    if (sex) {
      query += ' AND p.sex = ?';
      params.push(sex);
    }

    query += ' ORDER BY p.created_at DESC';

    const [patients] = await db.query(query, params);

    res.json({ success: true, patients });
  } catch (err) {
    console.error('Fetch patients error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/patients/:id - Get patient by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const [patients] = await db.query(
      `SELECT p.*, f.facility_name, f.facility_type
       FROM patients p
       LEFT JOIN facilities f ON p.facility_id = f.facility_id
       WHERE p.patient_id = ?`,
      [req.params.id]
    );

    if (patients.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'Patient not found' });
    }

    // Check if user has permission to view this patient
    const patient = patients[0];
    if (
      req.user.role === 'patient' &&
      patient.created_by !== req.user.user_id
    ) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    res.json({ success: true, patient });
  } catch (err) {
    console.error('Fetch patient error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});
// POST /api/patients/register - Register a new patient (P2.1)
router.post('/register', authenticateToken, async (req, res) => {
  const connection = await db.getConnection();
  
  try {
    await connection.beginTransaction();

    // Check if user has permission (Admin/Physician only)
    if (!['admin', 'physician'].includes(req.user.role)) {
      await connection.rollback();
      return res.status(403).json({
        success: false,
        message: 'Access denied. Only administrators and physicians can register patients.',
      });
    }

    const {
      // Required fields (P2.1)
      firstName,
      middleName,
      lastName,
      suffix,
      birthDate,
      sex,
      motherName,
      fatherName,
      birthOrder,
      branch, // facility_id

      // Optional fields
      civilStatus,
      nationality,
      contactPhone,
      email,
      currentCity,
      currentProvince,
      philhealthNo,
    } = req.body;

    // Validate required fields (P2.1)
    if (
      !firstName ||
      !lastName ||
      !birthDate ||
      !sex ||
      !motherName ||
      !fatherName ||
      birthOrder === undefined || birthOrder === null ||
      !branch
    ) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: first_name, last_name, birth_date, sex, mother_name, father_name, birth_order, facility_id',
      });
    }

    // Validate facility_id exists
    const [facilities] = await connection.query(
      'SELECT facility_id FROM facilities WHERE facility_id = ? AND is_active = TRUE',
      [branch]
    );

    if (facilities.length === 0) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: 'Invalid facility/branch selected',
      });
    }

    const facility_id = facilities[0].facility_id;

    // Generate UIC (P2.1): Mother's first 2 letters + Father's first 2 letters + Birth order + DOB
    const generateUIC = (motherName, fatherName, birthOrder, birthDate) => {
      const date = new Date(birthDate);
      const motherLetters = (motherName ? motherName.substring(0, 2) : 'XX').toUpperCase();
      const fatherLetters = (fatherName ? fatherName.substring(0, 2) : 'XX').toUpperCase();
      const birthOrderStr = String(birthOrder || 1).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      return `${motherLetters}${fatherLetters}${birthOrderStr}${month}-${day}-${year}`;
    };

    const uic = generateUIC(motherName, fatherName, birthOrder, birthDate);

    // Check for duplicate UIC in patients table (D2) (P2.1)
    const [existingPatients] = await connection.query(
      'SELECT patient_id FROM patients WHERE uic = ?',
      [uic]
    );

    if (existingPatients.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: 'Patient with this UIC already exists. Please check mother\'s name, father\'s name, birth order, and date of birth.',
      });
    }

    try {
      // Generate UUIDs
      const patientId = crypto.randomUUID();

      // Create patient record (P2.1)
      const currentAddress = JSON.stringify({
        city: currentCity || null,
        province: currentProvince || null,
      });

      await connection.query(
        `INSERT INTO patients 
        (patient_id, uic, first_name, middle_name, last_name, suffix, 
         birth_date, sex, civil_status, nationality, contact_phone, email, 
         current_address, current_city, current_province, philhealth_no, 
         mother_name, father_name, birth_order,
         facility_id, created_by, status, created_at, updated_at) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW(), NOW())`,
        [
          patientId,
          uic,
          firstName,
          middleName || null,
          lastName,
          suffix || null,
          birthDate,
          sex,
          civilStatus || null,
          nationality || 'Filipino',
          contactPhone || null,
          email || null,
          currentAddress,
          currentCity || null,
          currentProvince || null,
          philhealthNo || null,
          motherName,
          fatherName,
          birthOrder,
          facility_id,
          req.user.user_id, // Created by admin/physician
        ]
      );

      // Commit transaction
      await connection.commit();

      // Get user info for audit log
      const userInfo = await getUserInfoForAudit(req.user.user_id);

      // Log audit entry for patient creation (P2.1 - Log to audit_log D8)
      await logAudit({
        user_id: userInfo.user_id,
        user_name: userInfo.user_name,
        user_role: userInfo.user_role,
        action: 'CREATE',
        module: 'Patients',
        entity_type: 'patient',
        entity_id: patientId,
        record_id: patientId,
        new_value: {
          patient_id: patientId,
          uic,
          first_name: firstName,
          last_name: lastName,
          email,
          facility_id,
        },
        change_summary: `New patient registered: ${firstName} ${lastName} (UIC: ${uic})`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        status: 'success',
      });

      // Fetch the created patient
      const [newPatient] = await connection.query(
        'SELECT * FROM patients WHERE patient_id = ?',
        [patientId]
      );

      res.status(201).json({
        success: true,
        message: 'Patient registered successfully',
        data: {
          patient: newPatient[0],
          uic,
        },
      });
    } catch (error) {
      // Rollback transaction if error occurs
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  } catch (err) {
    console.error('Patient registration error:', err);
    res.status(500).json({
      success: false,
      message: 'Server error during registration',
      error: err.message,
    });
  }
});

// PUT /api/patients/:id - Update patient (P2.2)
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const {
      // Personal information
      first_name,
      middle_name,
      last_name,
      suffix,
      birth_date,
      sex,
      civil_status,
      nationality,

      // Contact information
      contact_phone,
      email,
      current_city,
      current_province,
      philhealth_no,
      mother_name,
      father_name,
      birth_order,
      guardian_name,
      guardian_relationship,
    } = req.body;

    const [patients] = await db.query(
      'SELECT * FROM patients WHERE patient_id = ?',
      [req.params.id]
    );

    if (patients.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'Patient not found' });
    }

    // Check permissions
    const patient = patients[0];
    if (
      req.user.role === 'patient' &&
      patient.created_by !== req.user.user_id
    ) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const currentAddress = JSON.stringify({
      city: current_city,
      province: current_province,
    });

    // Build the update query dynamically based on provided fields
    let updateFields = [];
    let updateValues = [];

    if (first_name !== undefined) {
      updateFields.push('first_name = ?');
      updateValues.push(first_name);
    }

    if (middle_name !== undefined) {
      updateFields.push('middle_name = ?');
      updateValues.push(middle_name);
    }

    if (last_name !== undefined) {
      updateFields.push('last_name = ?');
      updateValues.push(last_name);
    }

    if (suffix !== undefined) {
      updateFields.push('suffix = ?');
      updateValues.push(suffix);
    }

    if (birth_date !== undefined) {
      updateFields.push('birth_date = ?');
      updateValues.push(birth_date);
    }

    if (sex !== undefined) {
      updateFields.push('sex = ?');
      updateValues.push(sex);
    }

    if (civil_status !== undefined) {
      updateFields.push('civil_status = ?');
      updateValues.push(civil_status);
    }

    if (nationality !== undefined) {
      updateFields.push('nationality = ?');
      updateValues.push(nationality);
    }

    if (contact_phone !== undefined) {
      updateFields.push('contact_phone = ?');
      updateValues.push(contact_phone);
    }

    if (email !== undefined) {
      updateFields.push('email = ?');
      updateValues.push(email);
    }

    if (current_city !== undefined) {
      updateFields.push('current_city = ?');
      updateValues.push(current_city);
    }

    if (current_province !== undefined) {
      updateFields.push('current_province = ?');
      updateValues.push(current_province);
    }

    if (philhealth_no !== undefined) {
      updateFields.push('philhealth_no = ?');
      updateValues.push(philhealth_no);
    }

    if (mother_name !== undefined) {
      updateFields.push('mother_name = ?');
      updateValues.push(mother_name);
    }

    if (father_name !== undefined) {
      updateFields.push('father_name = ?');
      updateValues.push(father_name);
    }

    if (birth_order !== undefined) {
      updateFields.push('birth_order = ?');
      updateValues.push(birth_order);
    }

    updateFields.push('current_address = ?');
    updateValues.push(currentAddress);

    if (guardian_name !== undefined) {
      updateFields.push('guardian_name = ?');
      updateValues.push(guardian_name);
    }

    if (guardian_relationship !== undefined) {
      updateFields.push('guardian_relationship = ?');
      updateValues.push(guardian_relationship);
    }

    updateFields.push('updated_at = NOW()');
    updateValues.push(req.params.id);

    await db.query(
      `UPDATE patients SET ${updateFields.join(', ')} WHERE patient_id = ?`,
      updateValues
    );

    // Get updated patient data
    const [updatedPatients] = await db.query(
      `SELECT p.*, f.facility_name 
       FROM patients p
       LEFT JOIN facilities f ON p.facility_id = f.facility_id
       WHERE p.patient_id = ?`,
      [req.params.id]
    );

    const updatedPatient = updatedPatients[0];

    // Get user info for audit log
    const userInfo = await getUserInfoForAudit(req.user.user_id);

    // Log audit entry for patient update
    await logAudit({
      user_id: userInfo.user_id,
      user_name: userInfo.user_name,
      user_role: userInfo.user_role,
      action: 'UPDATE',
      module: 'Patients',
      entity_type: 'patient',
      entity_id: req.params.id,
      record_id: req.params.id,
      old_value: patient,
      new_value: updatedPatient,
      change_summary: `Patient updated: ${updatedPatient.first_name} ${updatedPatient.last_name} (UIC: ${updatedPatient.uic})`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: 'Patient updated successfully',
      patient: updatedPatient,
    });
  } catch (err) {
    console.error('Update patient error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/patients/:id - Soft delete patient (change status to inactive)
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    // Only admins and physicians can delete patients
    if (!['admin', 'physician'].includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message:
          'Access denied. Only administrators and physicians can delete patients.',
      });
    }

    const [patients] = await db.query(
      'SELECT * FROM patients WHERE patient_id = ?',
      [req.params.id]
    );

    if (patients.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'Patient not found' });
    }

    const patient = patients[0];

    // Soft delete - change status to inactive
    await db.query(
      "UPDATE patients SET status = 'inactive', updated_at = NOW() WHERE patient_id = ?",
      [req.params.id]
    );

    // Also deactivate associated user account
    await db.query(
      "UPDATE users SET status = 'inactive' WHERE user_id = (SELECT created_by FROM patients WHERE patient_id = ?)",
      [req.params.id]
    );

    // Get user info for audit log
    const userInfo = await getUserInfoForAudit(req.user.user_id);

    // Log audit entry for patient deletion
    await logAudit({
      user_id: userInfo.user_id,
      user_name: userInfo.user_name,
      user_role: userInfo.user_role,
      action: 'DELETE',
      module: 'Patients',
      entity_type: 'patient',
      entity_id: req.params.id,
      record_id: req.params.id,
      old_value: patient,
      change_summary: `Patient deactivated: ${patient.first_name} ${patient.last_name} (UIC: ${patient.uic})`,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    res.json({
      success: true,
      message: 'Patient deactivated successfully',
    });
  } catch (err) {
    console.error('Delete patient error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/patients/stats/overview - Get patient statistics
router.get('/stats/overview', authenticateToken, async (req, res) => {
  try {
    if (!['admin', 'physician', 'case_manager'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    // Total active patients
    const [totalCount] = await db.query(
      "SELECT COUNT(*) as total FROM patients WHERE status = 'active'"
    );

    // By gender
    const [byGender] = await db.query(
      "SELECT sex, COUNT(*) as count FROM patients WHERE status = 'active' GROUP BY sex"
    );

    // By facility
    const [byFacility] = await db.query(
      `SELECT f.facility_name, COUNT(p.patient_id) as count
       FROM facilities f
       LEFT JOIN patients p ON f.facility_id = p.facility_id AND p.status = 'active'
       WHERE f.is_active = 1
       GROUP BY f.facility_id
       ORDER BY count DESC
       LIMIT 10`
    );

    // New patients this month
    const [newThisMonth] = await db.query(
      `SELECT COUNT(*) as count 
       FROM patients 
       WHERE status = 'active' 
       AND MONTH(created_at) = MONTH(CURRENT_DATE())
       AND YEAR(created_at) = YEAR(CURRENT_DATE())`
    );

    res.json({
      success: true,
      data: {
        total: totalCount[0].total,
        byGender: byGender,
        byFacility: byFacility,
        newThisMonth: newThisMonth[0].count,
      },
    });
  } catch (err) {
    console.error('Fetch patient stats error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});


// GET /api/patients/by-user/:userId - Get patient by user ID
router.get('/by-user/:userId', authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params;

    // Users can view their own patient record, or admin/physician can view any
    if (req.user.user_id !== userId && !['admin', 'physician'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const [patients] = await db.query(
      `SELECT p.*, f.facility_name 
       FROM patients p
       LEFT JOIN facilities f ON p.facility_id = f.facility_id
       WHERE p.created_by = ?`,
      [userId]
    );

    if (patients.length === 0) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    res.json({ success: true, patient: patients[0] });
  } catch (err) {
    console.error('Fetch patient by user ID error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});


// Add this to your patients.js file, after the existing endpoints

// GET /api/patients/by-email/:email - Get patient by email
router.get('/by-email/:email', authenticateToken, async (req, res) => {
  try {
    const { email } = req.params;

    // Users can view their own patient record, or admin/physician can view any
    if (req.user.email !== email && !['admin', 'physician'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const [patients] = await db.query(
      `SELECT p.*, f.facility_name 
       FROM patients p
       LEFT JOIN facilities f ON p.facility_id = f.facility_id
       WHERE p.email = ?`,
      [email]
    );

    if (patients.length === 0) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    res.json({ success: true, patient: patients[0] });
  } catch (err) {
    console.error('Fetch patient by email error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});


// Add this to your patients.js file, after the existing endpoints

// GET /api/patients/find-patient - Find patient by various criteria
router.get('/find-patient', authenticateToken, async (req, res) => {
  try {
    const { userId, email, username } = req.query;
    
    // Users can view their own patient record, or admin/physician can view any
    if (req.user.user_id !== userId && req.user.email !== email && req.user.username !== username && 
        !['admin', 'physician'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    let patients = [];
    
    // Try to find by email first
    if (email) {
      const [patientsByEmail] = await db.query(
        `SELECT p.*, f.facility_name 
         FROM patients p
         LEFT JOIN facilities f ON p.facility_id = f.facility_id
         WHERE p.email = ?`,
        [email]
      );
      patients = patientsByEmail;
    }
    
    // If not found by email, try by username
    if (patients.length === 0 && username) {
      // First find the user with this username
      const [users] = await db.query(
        'SELECT email FROM users WHERE username = ?',
        [username]
      );
      
      if (users.length > 0) {
        const [patientsByUsername] = await db.query(
          `SELECT p.*, f.facility_name 
           FROM patients p
           LEFT JOIN facilities f ON p.facility_id = f.facility_id
           WHERE p.email = ?`,
          [users[0].email]
        );
        patients = patientsByUsername;
      }
    }
    
    // If still not found, try by user_id as created_by
    if (patients.length === 0 && userId) {
      const [patientsByUserId] = await db.query(
        `SELECT p.*, f.facility_name 
         FROM patients p
         LEFT JOIN facilities f ON p.facility_id = f.facility_id
         WHERE p.created_by = ?`,
        [userId]
      );
      patients = patientsByUserId;
    }

    if (patients.length === 0) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    res.json({ success: true, patient: patients[0] });
  } catch (err) {
    console.error('Find patient error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Add this to your patients.js file, after the existing endpoints

// GET /api/patients/by-creator/:userId - Get patient by the user who created them
router.get('/by-creator/:userId', authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params;

    // Users can view their own patient record, or admin/physician can view any
    if (req.user.user_id !== userId && !['admin', 'physician'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const [patients] = await db.query(
      `SELECT p.*, f.facility_name 
       FROM patients p
       LEFT JOIN facilities f ON p.facility_id = f.facility_id
       WHERE p.created_by = ?`,
      [userId]
    );

    if (patients.length === 0) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    res.json({ success: true, patient: patients[0] });
  } catch (err) {
    console.error('Fetch patient by creator error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/patients/:patientId/medications - Get patient's medications from dispensed prescriptions
router.get('/:patientId/medications', authenticateToken, async (req, res) => {
  try {
    const { patientId } = req.params;

    // Check permissions: patient can only view their own, staff can view any
    if (req.user.role === 'patient') {
      let patientIdFromUser = req.user.patient?.patient_id || req.user.patient_id;
      
      // If patient_id not in token, look it up from database using multiple methods
      if (!patientIdFromUser) {
        console.log('Patient ID not in token, looking up for user:', req.user.user_id);
        
        // Try multiple lookup methods
        let [patients] = await db.query(
          `SELECT patient_id FROM patients 
           WHERE (created_by = ? OR email IN (SELECT email FROM users WHERE user_id = ?))
           AND status = 'active'
           LIMIT 1`,
          [req.user.user_id, req.user.user_id]
        );
        
        // If not found with status filter, try without status filter
        if (patients.length === 0) {
          console.log('No active patient found, trying without status filter...');
          [patients] = await db.query(
            `SELECT patient_id FROM patients 
             WHERE created_by = ? OR email IN (SELECT email FROM users WHERE user_id = ?)
             LIMIT 1`,
            [req.user.user_id, req.user.user_id]
          );
        }
        
        // If still not found, try by email directly
        if (patients.length === 0 && req.user.email) {
          console.log('Trying to find patient by email:', req.user.email);
          [patients] = await db.query(
            `SELECT patient_id FROM patients 
             WHERE email = ?
             LIMIT 1`,
            [req.user.email]
          );
        }
        
        if (patients.length > 0) {
          patientIdFromUser = patients[0].patient_id;
          console.log('✅ Found patient_id:', patientIdFromUser);
        } else {
          console.error('❌ Patient record not found for user:', req.user.user_id, req.user.email);
          return res.status(403).json({ 
            success: false, 
            message: 'Patient record not found. Please contact support.' 
          });
        }
      }
      
      // Convert both to strings for comparison (UUIDs might be different types)
      const userPatientIdStr = String(patientIdFromUser).trim();
      const requestedPatientIdStr = String(patientId).trim();
      
      if (userPatientIdStr !== requestedPatientIdStr) {
        console.error('Access denied: patientId mismatch', {
          userPatientId: userPatientIdStr,
          requestedPatientId: requestedPatientIdStr,
          userId: req.user.user_id,
          role: req.user.role,
          email: req.user.email
        });
        return res.status(403).json({ 
          success: false, 
          message: 'Access denied: You can only view your own medications' 
        });
      }
      
      console.log('✅ Patient ID verified, proceeding with medication fetch');
    }

    // Get medications from prescriptions that have been dispensed
    // When a medication is dispensed, it automatically appears here for refill requests
    // (Same automatic behavior as reminders - dispense → automatically available for refill)
    // Also include ART regimen medications that have been dispensed
    const query = `
      SELECT DISTINCT
        m.medication_id,
        m.medication_name,
        m.generic_name,
        m.form,
        m.strength,
        m.is_art,
        pi.prescription_item_id,
        pi.dosage,
        pi.frequency,
        pi.quantity as prescribed_quantity,
        pi.instructions,
        p.prescription_id,
        p.prescription_number,
        p.start_date,
        p.end_date,
        p.status as prescription_status,
        MAX(de.dispensed_date) as last_dispense_date,
        SUM(de.quantity_dispensed) as total_dispensed,
        f.facility_name,
        u.full_name as prescriber_name,
        NULL as regimen_id,
        NULL as regimen_drug_id
      FROM prescriptions p
      INNER JOIN prescription_items pi ON p.prescription_id = pi.prescription_id
      INNER JOIN medications m ON pi.medication_id = m.medication_id
      INNER JOIN dispense_events de ON pi.prescription_item_id = de.prescription_item_id
      LEFT JOIN facilities f ON p.facility_id = f.facility_id
      LEFT JOIN users u ON p.prescriber_id = u.user_id
      WHERE p.patient_id = ?
        AND p.status = 'active'
        AND de.dispense_id IS NOT NULL
      GROUP BY 
        m.medication_id, m.medication_name, m.generic_name, m.form, m.strength, m.is_art,
        pi.prescription_item_id, pi.dosage, pi.frequency, pi.quantity, pi.instructions,
        p.prescription_id, p.prescription_number, p.start_date, p.end_date, p.status,
        f.facility_name, u.full_name
      
      UNION ALL
      
      -- ART Regimen medications that have been dispensed
      SELECT DISTINCT
        m.medication_id,
        m.medication_name,
        m.generic_name,
        m.form,
        m.strength,
        m.is_art,
        NULL as prescription_item_id,
        ard.dosage,
        CONCAT(ard.pills_per_day, ' pill(s) per day') as frequency,
        ard.pills_dispensed as prescribed_quantity,
        NULL as instructions,
        NULL as prescription_id,
        CONCAT('ART-', ar.regimen_id) as prescription_number,
        ar.start_date,
        ar.stop_date as end_date,
        ar.status as prescription_status,
        ard.last_dispensed_date as last_dispense_date,
        ard.pills_dispensed as total_dispensed,
        f.facility_name,
        u.full_name as prescriber_name,
        ar.regimen_id,
        ard.regimen_drug_id
      FROM art_regimens ar
      INNER JOIN art_regimen_drugs ard ON ar.regimen_id = ard.regimen_id
      INNER JOIN medications m ON ard.medication_id = m.medication_id
      LEFT JOIN facilities f ON ar.facility_id = f.facility_id
      LEFT JOIN users u ON ar.provider_id = u.user_id
      WHERE ar.patient_id = ?
        AND ar.status = 'active'
        AND ard.pills_dispensed > 0
        AND ard.last_dispensed_date IS NOT NULL
      
      ORDER BY last_dispense_date DESC, medication_name ASC
    `;

    const [medications] = await db.query(query, [patientId, patientId]);

    // Enhance each medication with adherence data and calculated remaining pills
    const medicationsWithRefill = await Promise.all(medications.map(async (med) => {
      let nextRefill = null;
      let estimatedRemainingPills = null;
      let adherencePercentage = 0;
      let daysSinceLastDispense = null;
      
      // Calculate remaining pills for dispensed medications
      // All medications here have been dispensed (from dispense_events)
      if (med.last_dispense_date && med.total_dispensed) {
        const lastDispense = new Date(med.last_dispense_date);
        const today = new Date();
        daysSinceLastDispense = Math.ceil((today - lastDispense) / (1000 * 60 * 60 * 24));
        
        // Calculate next refill date
        if (med.end_date) {
          nextRefill = med.end_date;
        } else {
          // Calculate based on last dispense and typical 30-day supply
          lastDispense.setDate(lastDispense.getDate() + 30);
          nextRefill = lastDispense.toISOString().split('T')[0];
        }

        // Get adherence data for this prescription or ART regimen
        if (med.prescription_id) {
          const [adherenceData] = await db.query(
            `SELECT 
              AVG(adherence_percentage) as avg_adherence,
              COUNT(CASE WHEN taken = TRUE THEN 1 END) as taken_count,
              COUNT(*) as total_records
             FROM medication_adherence
             WHERE prescription_id = ?
               AND adherence_date >= DATE_SUB(CURRENT_DATE, INTERVAL 30 DAY)`,
            [med.prescription_id]
          );

          if (adherenceData.length > 0 && adherenceData[0].avg_adherence) {
            adherencePercentage = Math.round(adherenceData[0].avg_adherence);
          }
        } else if (med.regimen_id) {
          // For ART regimens, check missed_doses from art_regimen_drugs
          const [artDrug] = await db.query(
            `SELECT missed_doses, pills_per_day, pills_dispensed, pills_remaining
             FROM art_regimen_drugs 
             WHERE regimen_drug_id = ?`,
            [med.regimen_drug_id]
          );
          if (artDrug.length > 0 && artDrug[0].pills_dispensed > 0) {
            // Calculate adherence based on missed doses
            const totalDosesExpected = daysSinceLastDispense * artDrug[0].pills_per_day;
            const missedDoses = artDrug[0].missed_doses || 0;
            const takenDoses = totalDosesExpected - missedDoses;
            if (totalDosesExpected > 0) {
              adherencePercentage = Math.round((takenDoses / totalDosesExpected) * 100);
            }
          }
        }

        // Estimate remaining pills based on:
        // - Total dispensed quantity
        // - Days since last dispense
        // - Pills per day (estimated from frequency or from ART regimen)
        // - Adherence percentage
        
        // For ART regimens, get pills_per_day from art_regimen_drugs
        let pillsPerDay = 1;
        if (med.regimen_drug_id) {
          // This is an ART regimen medication - get pills_per_day from art_regimen_drugs
          const [artDrug] = await db.query(
            'SELECT pills_per_day FROM art_regimen_drugs WHERE regimen_drug_id = ?',
            [med.regimen_drug_id]
          );
          if (artDrug.length > 0) {
            pillsPerDay = artDrug[0].pills_per_day || 1;
          }
        } else {
          // Regular prescription - estimate from frequency
          pillsPerDay = med.frequency?.toLowerCase().includes('twice') ? 2 :
                       med.frequency?.toLowerCase().includes('three') ? 3 :
                       med.frequency?.toLowerCase().includes('four') ? 4 : 1;
        }
        
        const expectedConsumed = daysSinceLastDispense * pillsPerDay * (adherencePercentage / 100);
        estimatedRemainingPills = Math.max(0, Math.round(med.total_dispensed - expectedConsumed));
      }

      return {
        ...med,
        prescription: med.prescription_id ? {
          prescription_id: med.prescription_id,
          prescription_number: med.prescription_number,
          start_date: med.start_date,
          end_date: med.end_date,
          status: med.prescription_status,
        } : null,
        next_refill: nextRefill,
        estimated_remaining_pills: estimatedRemainingPills,
        adherence_percentage: adherencePercentage,
        days_since_last_dispense: daysSinceLastDispense,
        is_eligible_for_refill: estimatedRemainingPills !== null && estimatedRemainingPills <= 10,
      };
    }));

    res.json({
      success: true,
      data: medicationsWithRefill,
    });
  } catch (err) {
    console.error('Error fetching patient medications:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch patient medications',
      error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
    });
  }
});

export default router;

import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db.js';
import { logAudit, getUserInfoForAudit, getClientIp } from '../utils/auditLogger.js';
import { authenticateToken } from './auth.js';

const router = express.Router();

// Socket.IO instance (set by server.js)
let io = null;
export const setSocketIO = (socketIO) => {
  io = socketIO;
};

// Get all inventory items
router.get('/', async (req, res) => {
  try {
    const { facility_id } = req.query;

    let query = `
      SELECT mi.*, m.medication_name, f.facility_name
      FROM medication_inventory mi
      JOIN medications m ON mi.medication_id = m.medication_id
      JOIN facilities f ON mi.facility_id = f.facility_id
    `;

    const params = [];

    if (facility_id) {
      query += ' WHERE mi.facility_id = ?';
      params.push(facility_id);
    }

    query += ' ORDER BY m.medication_name';

    const [results] = await db.query(query, params);

    res.json({
      success: true,
      data: results,
    });
  } catch (error) {
    console.error('Error fetching inventory:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory',
      error: error.message,
    });
  }
});

// Get inventory item by ID
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const query = `
      SELECT mi.*, m.medication_name, f.facility_name
      FROM medication_inventory mi
      JOIN medications m ON mi.medication_id = m.medication_id
      JOIN facilities f ON mi.facility_id = f.facility_id
      WHERE mi.inventory_id = ?
    `;

    const [results] = await db.query(query, [id]);

    if (results.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Inventory item not found',
      });
    }

    res.json({
      success: true,
      data: results[0],
    });
  } catch (error) {
    console.error('Error fetching inventory item:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory item',
      error: error.message,
    });
  }
});

// Add new inventory item (P4.4)
router.post('/', authenticateToken, async (req, res) => {
  let userInfo = null;

  try {
    const {
      medication_id,
      batch_number,
      quantity_on_hand,
      unit,
      expiry_date,
      reorder_level,
      supplier,
      cost_per_unit,
    } = req.body;

    // Get user info for audit logging
    if (req.user?.user_id) {
      userInfo = await getUserInfoForAudit(req.user.user_id);
    }

    // Get facility_id from authenticated user
    const facility_id = req.user?.facility_id;
    if (!facility_id) {
      return res.status(400).json({
        success: false,
        message: 'User facility not found. Please ensure you are assigned to a facility.',
      });
    }

    // Check if medication exists
    const [medCheck] = await db.query(
      'SELECT medication_id, medication_name FROM medications WHERE medication_id = ?',
      [medication_id]
    );
    if (medCheck.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Medication not found',
      });
    }

    // Check if facility exists
    const [facilityCheck] = await db.query(
      'SELECT facility_id, facility_name FROM facilities WHERE facility_id = ?',
      [facility_id]
    );
    if (facilityCheck.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Facility not found',
      });
    }

    const inventory_id = uuidv4();

    const query = `
      INSERT INTO medication_inventory (
        inventory_id, medication_id, facility_id, batch_number,
        quantity_on_hand, unit, expiry_date, reorder_level, 
        supplier, cost_per_unit
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await db.query(query, [
      inventory_id,
      medication_id,
      facility_id,
      batch_number || null,
      quantity_on_hand,
      unit,
      expiry_date || null,
      reorder_level || 0,
      supplier || null,
      cost_per_unit || null,
    ]);

    // Check alerts
    const alerts = [];
    if (quantity_on_hand <= (reorder_level || 0)) {
      alerts.push({
        type: 'low_stock',
        message: `${medCheck[0].medication_name} is at or below reorder level. Current: ${quantity_on_hand}, Reorder level: ${reorder_level || 0}`,
      });
    }

    if (expiry_date) {
      const expiryDate = new Date(expiry_date);
      const today = new Date();
      const monthsUntilExpiry = (expiryDate - today) / (1000 * 60 * 60 * 24 * 30);
      if (monthsUntilExpiry < 3 && monthsUntilExpiry > 0) {
        alerts.push({
          type: 'expiring_soon',
          message: `${medCheck[0].medication_name} is expiring soon. Expiry date: ${expiry_date}`,
        });
      }
    }

    // Log audit entry (D8)
    if (userInfo) {
      await logAudit({
        user_id: userInfo.user_id,
        user_name: userInfo.user_name,
        user_role: userInfo.user_role,
        action: 'CREATE',
        module: 'Inventory',
        entity_type: 'medication_inventory',
        entity_id: inventory_id,
        record_id: inventory_id,
        new_value: {
          inventory_id,
          medication_id,
          facility_id,
          quantity_on_hand,
          reorder_level,
          expiry_date,
        },
        change_summary: `Added inventory for ${medCheck[0].medication_name} at ${facilityCheck[0].facility_name}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'],
        status: 'success',
      });
    }

    // Emit real-time inventory update
    if (io) {
      io.emit('inventoryUpdated', {
        inventory_id,
        action: 'created',
        medication_id,
        facility_id,
        quantity_on_hand,
        timestamp: new Date().toISOString()
      });
    }

    res.status(201).json({
      success: true,
      message: 'Inventory item added successfully',
      data: { inventory_id },
      alerts: alerts.length > 0 ? alerts : undefined,
    });
  } catch (error) {
    console.error('Error adding inventory item:', error);

    // Log failed audit entry
    if (userInfo) {
      await logAudit({
        user_id: userInfo.user_id,
        user_name: userInfo.user_name,
        user_role: userInfo.user_role,
        action: 'CREATE',
        module: 'Inventory',
        entity_type: 'medication_inventory',
        status: 'failed',
        error_message: error.message,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'],
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to add inventory item',
      error: error.message,
    });
  }
});

// Update inventory item (P4.4)
router.put('/:id', authenticateToken, async (req, res) => {
  let userInfo = null;

  try {
    const { id } = req.params;
    const {
      quantity_on_hand,
      unit,
      expiry_date,
      reorder_level,
      supplier,
      cost_per_unit,
      facility_id,
    } = req.body;

    // Get user info for audit logging
    if (req.user?.user_id) {
      userInfo = await getUserInfoForAudit(req.user.user_id);
    }

    // Check if inventory item exists and get old values (D4)
    const [oldItem] = await db.query(
      `SELECT mi.*, m.medication_name, f.facility_name
       FROM medication_inventory mi
       JOIN medications m ON mi.medication_id = m.medication_id
       JOIN facilities f ON mi.facility_id = f.facility_id
       WHERE mi.inventory_id = ?`,
      [id]
    );
    if (oldItem.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Inventory item not found',
      });
    }

    const oldValue = oldItem[0];

    // Check if user has permission to update facility (admin, case_manager, nurse)
    const userRole = req.user?.role?.toLowerCase();
    const allowedRoles = ['admin', 'case_manager', 'nurse'];
    const canUpdateFacility = allowedRoles.includes(userRole);

    // If facility_id is provided, validate it and check permissions
    if (facility_id !== undefined) {
      if (!canUpdateFacility) {
        return res.status(403).json({
          success: false,
          message: 'You do not have permission to update facility. Only admin, case_manager, and nurse can update facility.',
        });
      }

      // Validate facility exists
      const [facilityCheck] = await db.query(
        'SELECT facility_id, facility_name FROM facilities WHERE facility_id = ?',
        [facility_id]
      );
      if (facilityCheck.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Facility not found',
        });
      }
    }

    // Build dynamic query based on what fields are being updated
    const updateFields = [];
    const updateValues = [];

    if (quantity_on_hand !== undefined) {
      updateFields.push('quantity_on_hand = ?');
      updateValues.push(quantity_on_hand);
    }
    if (unit !== undefined) {
      updateFields.push('unit = ?');
      updateValues.push(unit);
    }
    if (expiry_date !== undefined) {
      updateFields.push('expiry_date = ?');
      updateValues.push(expiry_date);
    }
    if (reorder_level !== undefined) {
      updateFields.push('reorder_level = ?');
      updateValues.push(reorder_level);
    }
    if (supplier !== undefined) {
      updateFields.push('supplier = ?');
      updateValues.push(supplier);
    }
    if (cost_per_unit !== undefined) {
      updateFields.push('cost_per_unit = ?');
      updateValues.push(cost_per_unit);
    }
    if (facility_id !== undefined && canUpdateFacility) {
      updateFields.push('facility_id = ?');
      updateValues.push(facility_id);
    }

    if (updateFields.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No fields to update',
      });
    }

    updateValues.push(id);

    const query = `
      UPDATE medication_inventory SET
        ${updateFields.join(', ')}
      WHERE inventory_id = ?
    `;

    await db.query(query, updateValues);

    // Check reorder_level alert: generate alert if quantity_on_hand <= reorder_level
    const alerts = [];
    if (quantity_on_hand <= reorder_level) {
      alerts.push({
        type: 'low_stock',
        message: `${oldValue.medication_name} is at or below reorder level. Current: ${quantity_on_hand}, Reorder level: ${reorder_level}`,
      });
    }

    // Check expiry_date alert: generate alert if expiring soon (within 3 months)
    if (expiry_date) {
      const expiryDate = new Date(expiry_date);
      const today = new Date();
      const monthsUntilExpiry = (expiryDate - today) / (1000 * 60 * 60 * 24 * 30);
      if (monthsUntilExpiry < 3 && monthsUntilExpiry > 0) {
        alerts.push({
          type: 'expiring_soon',
          message: `${oldValue.medication_name} is expiring soon. Expiry date: ${expiry_date}`,
        });
      } else if (monthsUntilExpiry < 0) {
        alerts.push({
          type: 'expired',
          message: `${oldValue.medication_name} has expired. Expiry date: ${expiry_date}`,
        });
      }
    }

    // Get updated facility name if facility was changed
    let newFacilityName = oldValue.facility_name;
    if (facility_id !== undefined && facility_id !== oldValue.facility_id) {
      const [newFacility] = await db.query(
        'SELECT facility_name FROM facilities WHERE facility_id = ?',
        [facility_id]
      );
      if (newFacility.length > 0) {
        newFacilityName = newFacility[0].facility_name;
      }
    }

    // Log audit entry (D8)
    if (userInfo) {
      const oldAuditValue = {
        quantity_on_hand: oldValue.quantity_on_hand,
        reorder_level: oldValue.reorder_level,
        expiry_date: oldValue.expiry_date,
        facility_id: oldValue.facility_id,
        facility_name: oldValue.facility_name,
      };
      const newAuditValue = {
        quantity_on_hand: quantity_on_hand !== undefined ? quantity_on_hand : oldValue.quantity_on_hand,
        reorder_level: reorder_level !== undefined ? reorder_level : oldValue.reorder_level,
        expiry_date: expiry_date !== undefined ? expiry_date : oldValue.expiry_date,
        facility_id: facility_id !== undefined ? facility_id : oldValue.facility_id,
        facility_name: newFacilityName,
      };
      
      await logAudit({
        user_id: userInfo.user_id,
        user_name: userInfo.user_name,
        user_role: userInfo.user_role,
        action: 'UPDATE',
        module: 'Inventory',
        entity_type: 'medication_inventory',
        entity_id: id,
        record_id: id,
        old_value: oldAuditValue,
        new_value: newAuditValue,
        change_summary: `Updated inventory for ${oldValue.medication_name}${facility_id !== undefined && facility_id !== oldValue.facility_id ? ` - Facility changed from ${oldValue.facility_name} to ${newFacilityName}` : ` at ${oldValue.facility_name}`}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'],
        status: 'success',
      });
    }

    // Emit real-time inventory update
    if (io) {
      io.emit('inventoryUpdated', {
        inventory_id: id,
        action: 'updated',
        medication_id: oldValue.medication_id,
        facility_id: facility_id !== undefined ? facility_id : oldValue.facility_id,
        quantity_on_hand: quantity_on_hand !== undefined ? quantity_on_hand : oldValue.quantity_on_hand,
        timestamp: new Date().toISOString()
      });
    }

    res.json({
      success: true,
      message: 'Inventory item updated successfully',
      alerts: alerts.length > 0 ? alerts : undefined,
    });
  } catch (error) {
    console.error('Error updating inventory item:', error);

    // Log failed audit entry
    if (userInfo) {
      await logAudit({
        user_id: userInfo.user_id,
        user_name: userInfo.user_name,
        user_role: userInfo.user_role,
        action: 'UPDATE',
        module: 'Inventory',
        entity_type: 'medication_inventory',
        entity_id: id,
        status: 'failed',
        error_message: error.message,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'],
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update inventory item',
      error: error.message,
    });
  }
});

// Restock inventory item (P4.4) - Updated to create transaction record
router.post('/:id/restock', authenticateToken, async (req, res) => {
  let userInfo = null;

  try {
    const { id } = req.params;
    const { quantity, batch_number, cost_per_unit, transaction_reason, reference_id, reference_type } = req.body;

    // Get user info for audit logging
    if (req.user?.user_id) {
      userInfo = await getUserInfoForAudit(req.user.user_id);
    }

    const performed_by = req.user?.user_id;
    if (!performed_by) {
      return res.status(401).json({
        success: false,
        message: 'User not authenticated',
      });
    }

    // Check if inventory item exists (D4)
    const [check] = await db.query(
      `SELECT mi.*, m.medication_name, f.facility_name
       FROM medication_inventory mi
       JOIN medications m ON mi.medication_id = m.medication_id
       JOIN facilities f ON mi.facility_id = f.facility_id
       WHERE mi.inventory_id = ?`,
      [id]
    );

    if (check.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Inventory item not found',
      });
    }

    const inventoryItem = check[0];
    const currentQuantity = inventoryItem.quantity_on_hand;
    const quantityChange = parseInt(quantity);
    const newQuantity = currentQuantity + quantityChange;

    // Update inventory
    let query = `
      UPDATE medication_inventory SET
        quantity_on_hand = ?, last_restocked = CURDATE()
    `;

    const params = [newQuantity];

    if (batch_number) {
      query += ', batch_number = ?';
      params.push(batch_number);
    }

    if (cost_per_unit) {
      query += ', cost_per_unit = ?';
      params.push(cost_per_unit);
    }

    query += ' WHERE inventory_id = ?';
    params.push(id);

    await db.query(query, params);

    // Create transaction record (Module 14.2)
    try {
      const transaction_id = uuidv4();
      const transactionQuery = `
        INSERT INTO inventory_transactions (
          transaction_id, inventory_id, transaction_type, quantity_change,
          quantity_before, quantity_after, batch_number, transaction_reason,
          performed_by, facility_id, transaction_date, reference_id, reference_type
        ) VALUES (?, ?, 'restock', ?, ?, ?, ?, ?, ?, ?, CURDATE(), ?, ?)
      `;

      await db.query(transactionQuery, [
        transaction_id,
        id,
        quantityChange,
        currentQuantity,
        newQuantity,
        batch_number || null,
        transaction_reason || 'Manual restock',
        performed_by,
        inventoryItem.facility_id,
        reference_id || null,
        reference_type || null,
      ]);
    } catch (transactionError) {
      console.warn('Failed to create transaction record (table may not exist yet):', transactionError.message);
      // Continue even if transaction table doesn't exist yet
    }

    // Check and resolve low stock alerts
    try {
      if (newQuantity > inventoryItem.reorder_level) {
        // Resolve low stock alerts if quantity is now above reorder level
        await db.query(
          `UPDATE inventory_alerts 
           SET acknowledged = 1, acknowledged_by = ?, acknowledged_at = NOW()
           WHERE inventory_id = ? AND alert_type = 'low_stock' AND acknowledged = 0`,
          [performed_by, id]
        );
      }
    } catch (alertError) {
      console.warn('Failed to update alerts (table may not exist yet):', alertError.message);
    }

    // Check alerts after restock
    const alerts = [];
    if (newQuantity <= inventoryItem.reorder_level) {
      alerts.push({
        type: 'low_stock',
        message: `Still at or below reorder level after restock. Current: ${newQuantity}, Reorder level: ${inventoryItem.reorder_level}`,
      });
    }

    // Log audit entry (D8)
    if (userInfo) {
      await logAudit({
        user_id: userInfo.user_id,
        user_name: userInfo.user_name,
        user_role: userInfo.user_role,
        action: 'RESTOCK',
        module: 'Inventory',
        entity_type: 'medication_inventory',
        entity_id: id,
        record_id: id,
        old_value: {
          quantity_on_hand: currentQuantity,
        },
        new_value: {
          quantity_on_hand: newQuantity,
        },
        change_summary: `Restocked ${inventoryItem.medication_name} with ${quantity} units at ${inventoryItem.facility_name}`,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'],
        status: 'success',
      });
    }

    // Emit real-time inventory update
    if (io) {
      io.emit('inventoryUpdated', {
        inventory_id: id,
        action: 'restocked',
        medication_id: inventoryItem.medication_id,
        facility_id: inventoryItem.facility_id,
        quantity_on_hand: newQuantity,
        quantity_change: quantityChange,
        timestamp: new Date().toISOString()
      });
    }

    res.json({
      success: true,
      message: 'Inventory item restocked successfully',
      data: {
        previousQuantity: currentQuantity,
        quantityAdded: quantityChange,
        newQuantity,
      },
      alerts: alerts.length > 0 ? alerts : undefined,
    });
  } catch (error) {
    console.error('Error restocking inventory item:', error);

    // Log failed audit entry
    if (userInfo) {
      await logAudit({
        user_id: userInfo.user_id,
        user_name: userInfo.user_name,
        user_role: userInfo.user_role,
        action: 'RESTOCK',
        module: 'Inventory',
        entity_type: 'medication_inventory',
        entity_id: id,
        status: 'failed',
        error_message: error.message,
        ip_address: getClientIp(req),
        user_agent: req.headers['user-agent'],
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to restock inventory item',
      error: error.message,
    });
  }
});

// Delete inventory item
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Check if inventory item exists
    const [check] = await db.query(
      'SELECT inventory_id FROM medication_inventory WHERE inventory_id = ?',
      [id]
    );
    if (check.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Inventory item not found',
      });
    }

    await db.query('DELETE FROM medication_inventory WHERE inventory_id = ?', [
      id,
    ]);

    // Log to audit
    await db.query(
      'INSERT INTO audit_log (table_name, record_id, action, user_id, timestamp) VALUES (?, ?, ?, ?, NOW())',
      ['medication_inventory', id, 'DELETE', req.user?.user_id || null]
    );

    res.json({
      success: true,
      message: 'Inventory item deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting inventory item:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete inventory item',
      error: error.message,
    });
  }
});

// Get low stock items
router.get('/alerts/low-stock', async (req, res) => {
  try {
    const { facility_id } = req.query;

    let query = `
      SELECT mi.*, m.medication_name, f.facility_name
      FROM medication_inventory mi
      JOIN medications m ON mi.medication_id = m.medication_id
      JOIN facilities f ON mi.facility_id = f.facility_id
      WHERE mi.quantity_on_hand <= mi.reorder_level
    `;

    const params = [];

    if (facility_id) {
      query += ' AND mi.facility_id = ?';
      params.push(facility_id);
    }

    query += ' ORDER BY mi.quantity_on_hand ASC';

    const [results] = await db.query(query, params);

    res.json({
      success: true,
      data: results,
    });
  } catch (error) {
    console.error('Error fetching low stock items:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch low stock items',
      error: error.message,
    });
  }
});

// Get expiring items
router.get('/alerts/expiring', async (req, res) => {
  try {
    const { facility_id, months = 3 } = req.query;

    let query = `
      SELECT mi.*, m.medication_name, f.facility_name
      FROM medication_inventory mi
      JOIN medications m ON mi.medication_id = m.medication_id
      JOIN facilities f ON mi.facility_id = f.facility_id
      WHERE mi.expiry_date <= DATE_ADD(CURRENT_DATE(), INTERVAL ? MONTH)
    `;

    const params = [months];

    if (facility_id) {
      query += ' AND mi.facility_id = ?';
      params.push(facility_id);
    }

    query += ' ORDER BY mi.expiry_date ASC';

    const [results] = await db.query(query, params);

    res.json({
      success: true,
      data: results,
    });
  } catch (error) {
    console.error('Error fetching expiring items:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch expiring items',
      error: error.message,
    });
  }
});

export default router;

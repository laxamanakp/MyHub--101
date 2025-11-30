import { db } from '../db.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Automatic Inventory Alert Generation Scheduler
 * Checks for low stock and expiring items and generates alerts automatically
 */
class InventoryAlertScheduler {
  constructor(io = null) {
    this.io = io; // Socket.IO instance for real-time notifications
    this.isRunning = false;
    this.intervalId = null;
  }

  /**
   * Generate alerts for low stock items
   */
  async generateLowStockAlerts(facility_id = null) {
    try {
      let query = `
        SELECT 
          mi.inventory_id,
          mi.quantity_on_hand,
          mi.reorder_level,
          m.medication_name,
          f.facility_name,
          f.facility_id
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

      const [lowStockItems] = await db.query(query, params);
      const alertsCreated = [];

      for (const item of lowStockItems) {
        // Check if alert already exists
        const [existing] = await db.query(
          `SELECT alert_id FROM inventory_alerts 
           WHERE inventory_id = ? AND alert_type = 'low_stock' AND acknowledged = 0`,
          [item.inventory_id]
        );

        if (existing.length === 0) {
          const alert_id = uuidv4();
          const alert_level = item.quantity_on_hand === 0 ? 'critical' : 'warning';
          const message = `${item.medication_name} is at or below reorder level. Current: ${item.quantity_on_hand}, Reorder level: ${item.reorder_level}`;

          await db.query(
            `INSERT INTO inventory_alerts (
              alert_id, inventory_id, alert_type, alert_level,
              current_value, threshold_value, message
            ) VALUES (?, ?, 'low_stock', ?, ?, ?, ?)`,
            [alert_id, item.inventory_id, alert_level, item.quantity_on_hand, item.reorder_level, message]
          );

          alertsCreated.push({ alert_id, type: 'low_stock', inventory_id: item.inventory_id, facility_id: item.facility_id });

          // Emit real-time notification if Socket.IO is available
          if (this.io) {
            this.io.emit('inventoryAlertGenerated', {
              alert_id,
              alert_type: 'low_stock',
              alert_level,
              medication_name: item.medication_name,
              facility_id: item.facility_id,
              facility_name: item.facility_name,
              message,
              timestamp: new Date().toISOString()
            });
          }
        }
      }

      return alertsCreated;
    } catch (error) {
      console.error('Error generating low stock alerts:', error);
      throw error;
    }
  }

  /**
   * Generate alerts for expiring items
   */
  async generateExpiringAlerts(facility_id = null, months = 3) {
    try {
      let query = `
        SELECT 
          mi.inventory_id,
          mi.expiry_date,
          DATEDIFF(mi.expiry_date, CURDATE()) as days_until_expiry,
          m.medication_name,
          f.facility_name,
          f.facility_id
        FROM medication_inventory mi
        JOIN medications m ON mi.medication_id = m.medication_id
        JOIN facilities f ON mi.facility_id = f.facility_id
        WHERE mi.expiry_date IS NOT NULL
          AND mi.expiry_date <= DATE_ADD(CURDATE(), INTERVAL ? MONTH)
          AND mi.expiry_date >= CURDATE()
      `;

      const params = [months];
      if (facility_id) {
        query += ' AND mi.facility_id = ?';
        params.push(facility_id);
      }

      const [expiringItems] = await db.query(query, params);
      const alertsCreated = [];

      for (const item of expiringItems) {
        // Check if alert already exists
        const [existing] = await db.query(
          `SELECT alert_id FROM inventory_alerts 
           WHERE inventory_id = ? AND alert_type = 'expiring_soon' AND acknowledged = 0`,
          [item.inventory_id]
        );

        if (existing.length === 0) {
          const alert_id = uuidv4();
          const alert_level = item.days_until_expiry <= 30 ? 'critical' : 'warning';
          const message = `${item.medication_name} is expiring soon. Expiry date: ${item.expiry_date} (${item.days_until_expiry} days)`;

          await db.query(
            `INSERT INTO inventory_alerts (
              alert_id, inventory_id, alert_type, alert_level,
              current_value, threshold_value, message
            ) VALUES (?, ?, 'expiring_soon', ?, ?, ?, ?)`,
            [alert_id, item.inventory_id, alert_level, item.days_until_expiry, 90, message]
          );

          alertsCreated.push({ alert_id, type: 'expiring_soon', inventory_id: item.inventory_id, facility_id: item.facility_id });

          // Emit real-time notification if Socket.IO is available
          if (this.io) {
            this.io.emit('inventoryAlertGenerated', {
              alert_id,
              alert_type: 'expiring_soon',
              alert_level,
              medication_name: item.medication_name,
              facility_id: item.facility_id,
              facility_name: item.facility_name,
              message,
              timestamp: new Date().toISOString()
            });
          }
        }
      }

      return alertsCreated;
    } catch (error) {
      console.error('Error generating expiring alerts:', error);
      throw error;
    }
  }

  /**
   * Generate alerts for expired items
   */
  async generateExpiredAlerts(facility_id = null) {
    try {
      let query = `
        SELECT 
          mi.inventory_id,
          mi.expiry_date,
          DATEDIFF(CURDATE(), mi.expiry_date) as days_expired,
          m.medication_name,
          f.facility_name,
          f.facility_id
        FROM medication_inventory mi
        JOIN medications m ON mi.medication_id = m.medication_id
        JOIN facilities f ON mi.facility_id = f.facility_id
        WHERE mi.expiry_date IS NOT NULL
          AND mi.expiry_date < CURDATE()
      `;

      const params = [];
      if (facility_id) {
        query += ' AND mi.facility_id = ?';
        params.push(facility_id);
      }

      const [expiredItems] = await db.query(query, params);
      const alertsCreated = [];

      for (const item of expiredItems) {
        // Check if alert already exists
        const [existing] = await db.query(
          `SELECT alert_id FROM inventory_alerts 
           WHERE inventory_id = ? AND alert_type = 'expired' AND acknowledged = 0`,
          [item.inventory_id]
        );

        if (existing.length === 0) {
          const alert_id = uuidv4();
          const message = `${item.medication_name} has expired. Expiry date: ${item.expiry_date} (${item.days_expired} days ago)`;

          await db.query(
            `INSERT INTO inventory_alerts (
              alert_id, inventory_id, alert_type, alert_level,
              current_value, threshold_value, message
            ) VALUES (?, ?, 'expired', 'critical', ?, 0, ?)`,
            [alert_id, item.inventory_id, item.days_expired, message]
          );

          alertsCreated.push({ alert_id, type: 'expired', inventory_id: item.inventory_id, facility_id: item.facility_id });

          // Emit real-time notification if Socket.IO is available
          if (this.io) {
            this.io.emit('inventoryAlertGenerated', {
              alert_id,
              alert_type: 'expired',
              alert_level: 'critical',
              medication_name: item.medication_name,
              facility_id: item.facility_id,
              facility_name: item.facility_name,
              message,
              timestamp: new Date().toISOString()
            });
          }
        }
      }

      return alertsCreated;
    } catch (error) {
      console.error('Error generating expired alerts:', error);
      throw error;
    }
  }

  /**
   * Generate all alerts (low stock, expiring, expired)
   */
  async generateAllAlerts(facility_id = null, months = 3) {
    try {
      const lowStockAlerts = await this.generateLowStockAlerts(facility_id);
      const expiringAlerts = await this.generateExpiringAlerts(facility_id, months);
      const expiredAlerts = await this.generateExpiredAlerts(facility_id);

      return {
        low_stock: lowStockAlerts.length,
        expiring_soon: expiringAlerts.length,
        expired: expiredAlerts.length,
        total: lowStockAlerts.length + expiringAlerts.length + expiredAlerts.length,
        alerts: [...lowStockAlerts, ...expiringAlerts, ...expiredAlerts]
      };
    } catch (error) {
      console.error('Error generating all alerts:', error);
      throw error;
    }
  }

  /**
   * Start automatic alert generation scheduler
   * @param {number} intervalMinutes - Interval in minutes (default: 60 minutes)
   */
  start(intervalMinutes = 60) {
    if (this.isRunning) {
      console.log('⚠️ Inventory alert scheduler is already running');
      return;
    }

    console.log(`🔄 Starting inventory alert scheduler (every ${intervalMinutes} minutes)`);
    this.isRunning = true;

    // Run immediately on start
    this.generateAllAlerts()
      .then(result => {
        console.log(`✅ Initial alert generation: ${result.total} alerts created`);
      })
      .catch(error => {
        console.error('❌ Error in initial alert generation:', error);
      });

    // Schedule periodic runs
    const intervalMs = intervalMinutes * 60 * 1000;
    this.intervalId = setInterval(() => {
      this.generateAllAlerts()
        .then(result => {
          if (result.total > 0) {
            console.log(`✅ Scheduled alert generation: ${result.total} alerts created (${result.low_stock} low stock, ${result.expiring_soon} expiring, ${result.expired} expired)`);
          }
        })
        .catch(error => {
          console.error('❌ Error in scheduled alert generation:', error);
        });
    }, intervalMs);
  }

  /**
   * Stop automatic alert generation scheduler
   */
  stop() {
    if (!this.isRunning) {
      console.log('⚠️ Inventory alert scheduler is not running');
      return;
    }

    console.log('🛑 Stopping inventory alert scheduler');
    this.isRunning = false;

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * Set Socket.IO instance for real-time notifications
   */
  setSocketIO(io) {
    this.io = io;
  }
}

// Export singleton instance
let schedulerInstance = null;

export function getInventoryAlertScheduler(io = null) {
  if (!schedulerInstance) {
    schedulerInstance = new InventoryAlertScheduler(io);
  } else if (io) {
    schedulerInstance.setSocketIO(io);
  }
  return schedulerInstance;
}

export default InventoryAlertScheduler;


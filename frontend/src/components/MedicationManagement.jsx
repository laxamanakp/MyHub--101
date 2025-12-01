import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  Plus,
  Search,
  Filter,
  AlertCircle,
  Edit,
  Trash2,
  Pill,
  CheckCircle,
  XCircle,
  Package,
  Activity,
} from 'lucide-react';
import { API_BASE_URL } from '../config/api.js';

const MedicationManagement = () => {
  const [medications, setMedications] = useState([]);
  const [filteredMedications, setFilteredMedications] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all', 'art', 'controlled', 'active', 'inactive'
  const [showModal, setShowModal] = useState(false);
  const [selectedMedication, setSelectedMedication] = useState(null);
  const [modalMode, setModalMode] = useState('add'); // 'add', 'edit', 'view'
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [formData, setFormData] = useState({
    medication_name: '',
    generic_name: '',
    form: 'tablet',
    strength: '',
    atc_code: '',
    is_art: false,
    is_controlled: false,
    active: true,
  });

  const styles = {
    pageContainer: {
      padding: '20px',
      paddingTop: '100px',
      backgroundColor: 'white',
      minHeight: '100vh',
      fontFamily: 'Arial, sans-serif',
    },
    heroCard: {
      background: 'linear-gradient(to right, #D84040, #A31D1D)',
      padding: '30px',
      borderRadius: '12px',
      marginBottom: '30px',
      color: 'white',
    },
    heroTitle: {
      margin: 0,
      fontSize: '26px',
      fontWeight: '600',
    },
    heroSubtitle: {
      margin: '6px 0 0 0',
      color: '#F8F2DE',
      fontSize: '14px',
    },
    mainCard: {
      backgroundColor: 'white',
      borderRadius: '12px',
      boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
      overflow: 'hidden',
    },
    cardHeader: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '20px 25px',
      borderBottom: '1px solid #e9ecef',
    },
    cardTitle: {
      margin: 0,
      fontSize: '24px',
      color: '#A31D1D',
      fontWeight: 'bold',
    },
    addButton: {
      backgroundColor: '#ECDCBF',
      color: '#A31D1D',
      border: 'none',
      padding: '10px 18px',
      borderRadius: '6px',
      fontSize: '14px',
      fontWeight: '600',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      transition: 'background-color 0.2s',
    },
    filterContainer: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '15px',
      padding: '18px 25px',
      backgroundColor: '#f8f9fa',
      borderBottom: '1px solid #e9ecef',
    },
    searchInput: {
      flex: 1,
      minWidth: '240px',
      padding: '10px 14px',
      border: '1px solid #ced4da',
      borderRadius: '6px',
      fontSize: '14px',
    },
    filterSelect: {
      minWidth: '200px',
      padding: '10px 14px',
      border: '1px solid #ced4da',
      borderRadius: '6px',
      fontSize: '14px',
      backgroundColor: 'white',
      cursor: 'pointer',
    },
    statsText: {
      color: '#6c757d',
      fontSize: '13px',
      alignSelf: 'center',
    },
    tableWrapper: {
      overflowX: 'auto',
    },
    table: {
      width: '100%',
      borderCollapse: 'collapse',
    },
    tableHeaderCell: {
      padding: '12px 25px',
      textAlign: 'left',
      fontWeight: '600',
      fontSize: '13px',
      color: '#A31D1D',
      backgroundColor: '#F8F2DE',
      borderBottom: '2px solid #ECDCBF',
    },
    tableRow: {
      borderBottom: '1px solid #f1f1f1',
      transition: 'background-color 0.2s',
    },
    tableCell: {
      padding: '15px 25px',
      fontSize: '14px',
      color: '#4c4c4c',
      verticalAlign: 'top',
    },
    medName: {
      fontWeight: '600',
      color: '#A31D1D',
      marginBottom: '4px',
    },
    medMeta: {
      fontSize: '13px',
      color: '#6c757d',
    },
    detailList: {
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      fontSize: '13px',
      color: '#6c757d',
    },
    labelGroup: {
      display: 'flex',
      gap: '8px',
      flexWrap: 'wrap',
    },
    labelBadge: {
      padding: '4px 8px',
      borderRadius: '4px',
      fontSize: '11px',
      fontWeight: '700',
      textTransform: 'uppercase',
      color: 'white',
    },
    artBadge: {
      backgroundColor: '#6f42c1',
    },
    controlledBadge: {
      backgroundColor: '#dc3545',
    },
    statusBadge: {
      padding: '6px 10px',
      borderRadius: '4px',
      fontSize: '12px',
      fontWeight: '600',
      textTransform: 'capitalize',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
    },
    badgeActive: {
      backgroundColor: '#d4edda',
      color: '#155724',
    },
    badgeInactive: {
      backgroundColor: '#f8d7da',
      color: '#721c24',
    },
    actionsCell: {
      display: 'flex',
      gap: '10px',
      flexWrap: 'wrap',
    },
    actionButton: {
      padding: '6px 12px',
      border: 'none',
      borderRadius: '4px',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer',
      transition: 'background-color 0.2s',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
    },
    viewButton: {
      backgroundColor: '#D84040',
      color: 'white',
    },
    editButton: {
      backgroundColor: '#ECDCBF',
      color: '#A31D1D',
    },
    deleteButton: {
      backgroundColor: '#A31D1D',
      color: 'white',
    },
    toast: {
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      padding: '16px 20px',
      borderRadius: '8px',
      color: 'white',
      fontSize: '14px',
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
      zIndex: 1200,
      minWidth: '280px',
    },
    toastSuccess: {
      backgroundColor: '#28a745',
    },
    toastError: {
      backgroundColor: '#A31D1D',
    },
    toastInfo: {
      backgroundColor: '#17a2b8',
    },
    emptyState: {
      padding: '30px 0',
      textAlign: 'center',
      color: '#A31D1D',
      fontWeight: '500',
    },
    emptyStateText: {
      marginTop: '10px',
      color: '#6c757d',
      fontSize: '14px',
    },
    errorBanner: {
      backgroundColor: '#f8d7da',
      color: '#721c24',
      padding: '12px 20px',
      borderRadius: '8px',
      marginBottom: '20px',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
    },
  };

  // Fetch medications
  useEffect(() => {
    fetchMedications();
  }, []);

  // Filter medications when search or filter changes
  useEffect(() => {
    filterMedications();
  }, [searchTerm, filterType, medications]);

  // Auto-hide toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const fetchMedications = async () => {
    setLoading(true);
    setError(null);
    const token = localStorage.getItem('token');

    if (!token) {
      setError('Authentication required. Please log in.');
      setLoading(false);
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/medications`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setMedications(data.data || []);
      } else {
        throw new Error(data.message || 'Failed to fetch medications');
      }
    } catch (err) {
      console.error('Error fetching medications:', err);
      setError(err.message);
      setToast({
        message: err.message || 'Failed to load medications',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const filterMedications = () => {
    let filtered = [...medications];

    // Apply search filter
    if (searchTerm) {
      filtered = filtered.filter(
        (med) =>
          med.medication_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          med.generic_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          med.strength?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Apply type filter
    if (filterType === 'art') {
      filtered = filtered.filter((med) => med.is_art === 1 || med.is_art === true);
    } else if (filterType === 'controlled') {
      filtered = filtered.filter((med) => med.is_controlled === 1 || med.is_controlled === true);
    } else if (filterType === 'active') {
      filtered = filtered.filter((med) => med.active === 1 || med.active === true);
    } else if (filterType === 'inactive') {
      filtered = filtered.filter((med) => med.active === 0 || med.active === false);
    }

    setFilteredMedications(filtered);
  };

  const handleShowAddModal = () => {
    setSelectedMedication(null);
    setModalMode('add');
    setFormData({
      medication_name: '',
      generic_name: '',
      form: 'tablet',
      strength: '',
      atc_code: '',
      is_art: false,
      is_controlled: false,
      active: true,
    });
    setShowModal(true);
  };

  const handleShowEditModal = (medication) => {
    setSelectedMedication(medication);
    setModalMode('edit');
    setFormData({
      medication_name: medication.medication_name || '',
      generic_name: medication.generic_name || '',
      form: medication.form || 'tablet',
      strength: medication.strength || '',
      atc_code: medication.atc_code || '',
      is_art: medication.is_art === 1 || medication.is_art === true,
      is_controlled: medication.is_controlled === 1 || medication.is_controlled === true,
      active: medication.active === 1 || medication.active === true,
    });
    setShowModal(true);
  };

  const handleShowViewModal = (medication) => {
    setSelectedMedication(medication);
    setModalMode('view');
    setFormData({
      medication_name: medication.medication_name || '',
      generic_name: medication.generic_name || '',
      form: medication.form || 'tablet',
      strength: medication.strength || '',
      atc_code: medication.atc_code || '',
      is_art: medication.is_art === 1 || medication.is_art === true,
      is_controlled: medication.is_controlled === 1 || medication.is_controlled === true,
      active: medication.active === 1 || medication.active === true,
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setError(null);

    if (!formData.medication_name || !formData.form) {
      setToast({
        message: 'Medication name and form are required',
        type: 'error',
      });
      return;
    }

    try {
      const url =
        modalMode === 'add'
          ? `${API_BASE_URL}/medications`
          : `${API_BASE_URL}/medications/${selectedMedication.medication_id}`;
      const method = modalMode === 'add' ? 'POST' : 'PUT';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setToast({
          message: `Medication ${modalMode === 'add' ? 'added' : 'updated'} successfully`,
          type: 'success',
        });
        setShowModal(false);
        fetchMedications();
      } else {
        throw new Error(data.message || `Failed to ${modalMode === 'add' ? 'add' : 'update'} medication`);
      }
    } catch (err) {
      console.error(`Error ${modalMode === 'add' ? 'adding' : 'updating'} medication:`, err);
      setError(err.message);
      setToast({
        message: err.message || `Failed to ${modalMode === 'add' ? 'add' : 'update'} medication`,
        type: 'error',
      });
    }
  };

  const handleDelete = async (medication) => {
    if (!window.confirm(`Are you sure you want to delete "${medication.medication_name}"?`)) {
      return;
    }

    const token = localStorage.getItem('token');
    setError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/medications/${medication.medication_id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setToast({
          message: data.message || 'Medication deleted successfully',
          type: 'success',
        });
        fetchMedications();
      } else {
        throw new Error(data.message || 'Failed to delete medication');
      }
    } catch (err) {
      console.error('Error deleting medication:', err);
      setError(err.message);
      setToast({
        message: err.message || 'Failed to delete medication',
        type: 'error',
      });
    }
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData({
      ...formData,
      [name]: type === 'checkbox' ? checked : value,
    });
  };

  // Render medication rows for table layout
  const renderMedicationRows = () => {
    if (loading) {
      return (
        <tr>
          <td colSpan="5" style={styles.tableCell}>
            <div style={styles.emptyState}>
              <Activity size={24} color="#A31D1D" />
              <div style={styles.emptyStateText}>Loading medications...</div>
            </div>
          </td>
        </tr>
      );
    }

    if (filteredMedications.length === 0) {
      return (
        <tr>
          <td colSpan="5" style={styles.tableCell}>
            <div style={styles.emptyState}>
              <div style={styles.emptyStateText}>No medications found</div>
            </div>
          </td>
        </tr>
      );
    }

    return filteredMedications.map((medication) => {
      const isActive = medication.active === 1 || medication.active === true;
      const isArt = medication.is_art === 1 || medication.is_art === true;
      const isControlled =
        medication.is_controlled === 1 || medication.is_controlled === true;

      return (
        <tr
          key={medication.medication_id}
          style={styles.tableRow}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F8F2DE')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <td style={styles.tableCell}>
            <div style={styles.medName}>{medication.medication_name}</div>
            {medication.generic_name && (
              <div style={styles.medMeta}>{medication.generic_name}</div>
            )}
          </td>
          <td style={styles.tableCell}>
            <div style={styles.detailList}>
              <span>
                <strong>Form:</strong> {medication.form}
              </span>
              {medication.strength && (
                <span>
                  <strong>Strength:</strong> {medication.strength}
                </span>
              )}
              {medication.atc_code && (
                <span>
                  <strong>ATC:</strong> {medication.atc_code}
                </span>
              )}
            </div>
          </td>
          <td style={styles.tableCell}>
            <div style={styles.labelGroup}>
              {isArt && (
                <span style={{ ...styles.labelBadge, ...styles.artBadge }}>ART</span>
              )}
              {isControlled && (
                <span style={{ ...styles.labelBadge, ...styles.controlledBadge }}>
                  Controlled
                </span>
              )}
            </div>
          </td>
          <td style={styles.tableCell}>
            <span
              style={{
                ...styles.statusBadge,
                ...(isActive ? styles.badgeActive : styles.badgeInactive),
              }}
            >
              {isActive ? (
                <>
                  <CheckCircle size={14} />
                  Active
                </>
              ) : (
                <>
                  <XCircle size={14} />
                  Inactive
                </>
              )}
            </span>
          </td>
          <td style={styles.tableCell}>
            <div style={styles.actionsCell}>
              <button
                onClick={() => handleShowViewModal(medication)}
                style={{ ...styles.actionButton, ...styles.viewButton }}
              >
                View
              </button>
              <button
                onClick={() => handleShowEditModal(medication)}
                style={{ ...styles.actionButton, ...styles.editButton }}
              >
                <Edit size={14} />
                Edit
              </button>
              <button
                onClick={() => handleDelete(medication)}
                style={{ ...styles.actionButton, ...styles.deleteButton }}
              >
                <Trash2 size={14} />
                Delete
              </button>
            </div>
          </td>
        </tr>
      );
    });
  };

  return (
    <div style={styles.pageContainer}>
      {/* Toast Notification */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            backgroundColor:
              toast.type === 'success'
                ? '#28a745'
                : toast.type === 'error'
                ? '#dc3545'
                : '#17a2b8',
            color: 'white',
            padding: '16px 20px',
            borderRadius: '8px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            minWidth: '300px',
            animation: 'slideIn 0.3s ease',
            zIndex: 9999,
          }}
        >
          {toast.type === 'success' ? (
            <Check size={20} />
          ) : (
            <AlertCircle size={20} />
          )}
          <span style={{ fontSize: '14px' }}>{toast.message}</span>
        </div>
      )}

      {/* Hero Header */}
      <div style={styles.heroCard}>
        <h2 style={styles.heroTitle}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
            <Pill size={28} />
            Medication Management
          </span>
        </h2>
        <p style={styles.heroSubtitle}>
          Manage medication catalog, ART regimens, and controlled substances in one place.
        </p>
      </div>

      {/* Main Card */}
      <div style={styles.mainCard}>
        {/* Card Header */}
        <div style={styles.cardHeader}>
          <h1 style={styles.cardTitle}>Medication Catalog</h1>
          <button
            onClick={handleShowAddModal}
            style={styles.addButton}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F8F2DE')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ECDCBF')}
          >
            <Plus size={18} />
            Add Medication
          </button>
        </div>

        {/* Filters */}
        <div style={styles.filterContainer}>
          <div style={{ flex: 1, minWidth: '240px' }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={18}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#6c757d',
                }}
              />
              <input
                type="text"
                placeholder="Search medications..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  ...styles.searchInput,
                  paddingLeft: '40px',
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <Filter size={18} color="#6c757d" />
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              style={styles.filterSelect}
            >
              <option value="all">All Medications</option>
              <option value="art">ART Medications</option>
              <option value="controlled">Controlled Substances</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>

          <div style={styles.statsText}>
            Showing {filteredMedications.length} of {medications.length} medications
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div style={styles.errorBanner}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Medication List */}
        <div style={styles.tableWrapper}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.tableHeaderCell}>MEDICATION</th>
                <th style={styles.tableHeaderCell}>DETAILS</th>
                <th style={styles.tableHeaderCell}>LABELS</th>
                <th style={styles.tableHeaderCell}>STATUS</th>
                <th style={styles.tableHeaderCell}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>{renderMedicationRows()}</tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <MedicationModal
          mode={modalMode}
          medication={selectedMedication}
          formData={formData}
          onClose={() => setShowModal(false)}
          onSubmit={handleSubmit}
          onInputChange={handleInputChange}
        />
      )}

      {/* Add keyframes for animation */}
      <style>{`
        @keyframes slideIn {
          from {
            transform: translateX(100%);
            opacity: 0;
          }
          to {
            transform: translateX(0);
            opacity: 1;
          }
        }
        @keyframes spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
    </div>
  );
};

// Medication Modal Component
const MedicationModal = ({
  mode,
  medication,
  formData,
  onClose,
  onSubmit,
  onInputChange,
}) => {
  const isViewMode = mode === 'view';

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1000,
        padding: '20px',
      }}
    >
      <div
        style={{
          background: 'white',
          padding: '30px',
          borderRadius: '8px',
          width: '90%',
          maxWidth: '600px',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '20px',
          }}
        >
          <h2 style={{ margin: 0 }}>
            {mode === 'add'
              ? 'Add New Medication'
              : mode === 'edit'
              ? 'Edit Medication'
              : 'View Medication'}
          </h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '5px',
              borderRadius: '4px',
            }}
          >
            <X size={24} color="#6c757d" />
          </button>
        </div>

        <form onSubmit={onSubmit}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            {/* Medication Name */}
            <div>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                Medication Name <span style={{ color: '#dc3545' }}>*</span>
              </label>
              <input
                type="text"
                name="medication_name"
                value={formData.medication_name}
                onChange={onInputChange}
                disabled={isViewMode}
                required
                style={{
                  width: '100%',
                  padding: '10px',
                  border: '1px solid #ddd',
                  borderRadius: '6px',
                  fontSize: '14px',
                }}
              />
            </div>

            {/* Generic Name */}
            <div>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                Generic Name
              </label>
              <input
                type="text"
                name="generic_name"
                value={formData.generic_name}
                onChange={onInputChange}
                disabled={isViewMode}
                style={{
                  width: '100%',
                  padding: '10px',
                  border: '1px solid #ddd',
                  borderRadius: '6px',
                  fontSize: '14px',
                }}
              />
            </div>

            {/* Form and Strength */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                  Form <span style={{ color: '#dc3545' }}>*</span>
                </label>
                <select
                  name="form"
                  value={formData.form}
                  onChange={onInputChange}
                  disabled={isViewMode}
                  required
                  style={{
                    width: '100%',
                    padding: '10px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '14px',
                    cursor: isViewMode ? 'not-allowed' : 'pointer',
                  }}
                >
                  <option value="tablet">Tablet</option>
                  <option value="capsule">Capsule</option>
                  <option value="syrup">Syrup</option>
                  <option value="injection">Injection</option>
                  <option value="cream">Cream</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                  Strength
                </label>
                <input
                  type="text"
                  name="strength"
                  value={formData.strength}
                  onChange={onInputChange}
                  disabled={isViewMode}
                  placeholder="e.g., 500mg, 10mg/ml"
                  style={{
                    width: '100%',
                    padding: '10px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '14px',
                  }}
                />
              </div>
            </div>

            {/* ATC Code */}
            <div>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                ATC Code
              </label>
              <input
                type="text"
                name="atc_code"
                value={formData.atc_code}
                onChange={onInputChange}
                disabled={isViewMode}
                placeholder="e.g., J05AR20"
                style={{
                  width: '100%',
                  padding: '10px',
                  border: '1px solid #ddd',
                  borderRadius: '6px',
                  fontSize: '14px',
                }}
              />
            </div>

            {/* Checkboxes */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '15px',
                marginTop: '10px',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: isViewMode ? 'default' : 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  name="is_art"
                  checked={formData.is_art}
                  onChange={onInputChange}
                  disabled={isViewMode}
                  style={{ width: '18px', height: '18px', cursor: isViewMode ? 'not-allowed' : 'pointer' }}
                />
                <span style={{ fontWeight: 'bold' }}>ART Medication</span>
              </label>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: isViewMode ? 'default' : 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  name="is_controlled"
                  checked={formData.is_controlled}
                  onChange={onInputChange}
                  disabled={isViewMode}
                  style={{ width: '18px', height: '18px', cursor: isViewMode ? 'not-allowed' : 'pointer' }}
                />
                <span style={{ fontWeight: 'bold' }}>Controlled Substance</span>
              </label>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: isViewMode ? 'default' : 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  name="active"
                  checked={formData.active}
                  onChange={onInputChange}
                  disabled={isViewMode}
                  style={{ width: '18px', height: '18px', cursor: isViewMode ? 'not-allowed' : 'pointer' }}
                />
                <span style={{ fontWeight: 'bold' }}>Active</span>
              </label>
            </div>

            {/* Action Buttons */}
            {!isViewMode && (
              <div
                style={{
                  display: 'flex',
                  gap: '10px',
                  justifyContent: 'flex-end',
                  marginTop: '20px',
                }}
              >
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: '10px 20px',
                    background: '#6c757d',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 'bold',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: '10px 20px',
                    background: mode === 'add' ? '#28a745' : '#007bff',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 'bold',
                  }}
                >
                  {mode === 'add' ? 'Add Medication' : 'Update Medication'}
                </button>
              </div>
            )}
            {isViewMode && (
              <div
                style={{
                  display: 'flex',
                  gap: '10px',
                  justifyContent: 'flex-end',
                  marginTop: '20px',
                }}
              >
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: '10px 20px',
                    background: '#6c757d',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 'bold',
                  }}
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default MedicationManagement;


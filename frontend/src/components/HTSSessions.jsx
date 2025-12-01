import React, { useState, useEffect } from 'react';

const API_URL = 'http://localhost:5000/api';

const HTSSessions = () => {
  const [sessions, setSessions] = useState([]);
  const [patients, setPatients] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [clientTypes, setClientTypes] = useState([]);
  const [physicians, setPhysicians] = useState([]);
  const [filteredSessions, setFilteredSessions] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [resultFilter, setResultFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedSession, setSelectedSession] = useState(null);
  const [editSession, setEditSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editLoading, setEditLoading] = useState(false);
  const [newSession, setNewSession] = useState({
    patient_id: '',
    facility_id: '',
    tester_id: '',
    session_date: new Date().toISOString().split('T')[0],
    session_type: 'Facility-based',
    client_type: '',
    test_result: '',
    test_type: '',
    pre_test_counseling: true,
    consent_given: true,
    post_test_counseling: false,
    linkage_referred: false,
    referral_destination: '',
    remarks: '',
  });

  // Get auth token
  const getAuthToken = () => {
    return localStorage.getItem('token');
  };

  // Load HTS sessions from API
  const loadSessions = async () => {
    try {
      setLoading(true);
      const token = getAuthToken();
      if (!token) {
        setSessions([]);
        setLoading(false);
        return;
      }

      const response = await fetch(`${API_URL}/hts-sessions`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        console.log('HTS Sessions API Response:', data);
        if (data.success) {
          console.log('Loaded HTS sessions:', data.sessions?.length || 0);
          console.log('Sample session:', data.sessions?.[0]);
          setSessions(data.sessions || []);
        } else {
          console.error('API returned success=false:', data);
          console.error('Full API response:', JSON.stringify(data, null, 2));
          setSessions([]);
        }
      } else {
        const errorData = await response
          .json()
          .catch(() => ({ message: 'Unknown error' }));
        console.error(
          'Failed to load HTS sessions:',
          response.status,
          errorData
        );
        console.error('Full error response:', JSON.stringify(errorData, null, 2));
        // Don't show alert for empty results, just log to console
        if (response.status !== 200) {
          alert(
            `Failed to load HTS sessions: ${errorData.message || response.status}`
          );
        }
        setSessions([]);
      }
    } catch (error) {
      console.error('Error loading HTS sessions:', error);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  };

  // Load patients
  const loadPatients = async () => {
    try {
      const token = getAuthToken();
      if (!token) return;

      const response = await fetch(`${API_URL}/patients`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setPatients(data.patients || []);
        }
      }
    } catch (error) {
      console.error('Error loading patients:', error);
    }
  };

  // Load facilities
  const loadFacilities = async () => {
    try {
      const token = getAuthToken();
      if (!token) return;

      const response = await fetch(`${API_URL}/facilities`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        console.log('Facilities API Response:', data);
        if (data.success) {
          // Handle both data.facilities and data.data formats
          const facilitiesArray = data.data || data.facilities || [];
          console.log('Loaded facilities:', facilitiesArray.length);
          setFacilities(facilitiesArray);
        } else {
          console.error('API returned success=false for facilities:', data);
          setFacilities([]);
        }
      } else {
        console.error('Failed to load facilities:', response.status);
        setFacilities([]);
      }
    } catch (error) {
      console.error('Error loading facilities:', error);
      setFacilities([]);
    }
  };

  // Load client types
  const loadClientTypes = async () => {
    try {
      const token = getAuthToken();
      if (!token) return;

      const response = await fetch(`${API_URL}/client-types`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setClientTypes(data.client_types || []);
        }
      }
    } catch (error) {
      console.error('Error loading client types:', error);
      // If endpoint doesn't exist, set empty array
      setClientTypes([]);
    }
  };

  // Load physicians (testers/counselors)
  const loadPhysicians = async () => {
    try {
      const token = getAuthToken();
      if (!token) return;

      const response = await fetch(`${API_URL}/users/providers`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          console.log(
            'Loaded physicians for HTS:',
            data.providers?.length || 0
          );
          setPhysicians(data.providers || []);
        } else {
          console.error('API returned success=false for providers:', data);
        }
      } else {
        console.error('Failed to load providers:', response.status);
      }
    } catch (error) {
      console.error('Error loading physicians:', error);
    }
  };

  useEffect(() => {
    loadSessions();
    loadPatients();
    loadFacilities();
    loadClientTypes();
    loadPhysicians();
  }, []);

  // Filter sessions based on search and result filter
  useEffect(() => {
    let filtered = [...sessions]; // Create a copy

    if (searchTerm) {
      filtered = filtered.filter((session) => {
        const patientName = (session.patient_name || '').toLowerCase();
        return patientName.includes(searchTerm.toLowerCase());
      });
    }

    if (resultFilter !== 'all') {
      filtered = filtered.filter((session) => {
        const result = (session.test_result || '').toLowerCase();
        if (resultFilter === 'Positive')
          return result === 'positive' || result === 'reactive';
        if (resultFilter === 'Reactive')
          return result === 'positive' || result === 'reactive';
        if (resultFilter === 'Non-reactive')
          return result === 'negative' || result === 'non-reactive';
        return true;
      });
    }

    console.log(
      'Filtered HTS sessions:',
      filtered.length,
      'out of',
      sessions.length
    );
    setFilteredSessions(filtered);
  }, [searchTerm, resultFilter, sessions]);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;

    // If test result is positive or reactive, automatically refer for linkage
    if (
      name === 'test_result' &&
      (value === 'positive' || value === 'Positive' || value === 'Reactive')
    ) {
      setNewSession((prev) => ({
        ...prev,
        [name]: value,
        linkage_referred: true,
        // Set care_link_date to session_date (current date) when positive
        care_link_date: prev.session_date || new Date().toISOString().split('T')[0],
      }));
    } else {
      setNewSession((prev) => ({
        ...prev,
        [name]: type === 'checkbox' ? checked : value,
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (
      !newSession.patient_id ||
      !newSession.facility_id ||
      !newSession.tester_id ||
      !newSession.session_date ||
      !newSession.test_result
    ) {
      alert('Please fill in all required fields');
      return;
    }

    try {
      const token = getAuthToken();
      if (!token) {
        alert('Please log in to record HTS sessions');
        return;
      }

      // Prepare notes with additional fields that might not be in the backend schema
      const notesData = {
        session_type: newSession.session_type,
        client_type: newSession.client_type || null,
        consent_given: newSession.consent_given,
        referral_destination: newSession.referral_destination || null,
        remarks: newSession.remarks || null,
      };

      const response = await fetch(`${API_URL}/hts-sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          patient_id: newSession.patient_id,
          facility_id: newSession.facility_id,
          tester_id: newSession.tester_id,
          test_date: newSession.session_date,
          test_result: newSession.test_result,
          test_type: newSession.test_type || newSession.session_type || null,
          pre_test_counseling: newSession.pre_test_counseling || false,
          post_test_counseling: newSession.post_test_counseling || false,
          linked_to_care: newSession.linkage_referred || false,
          care_link_date: (() => {
            // If positive/reactive, automatically set care_link_date to session_date
            const isPositive = newSession.test_result === 'Positive' || 
                              newSession.test_result === 'Reactive' || 
                              newSession.test_result === 'positive' || 
                              newSession.test_result === 'reactive';
            if (isPositive || newSession.linkage_referred) {
              return newSession.session_date || new Date().toISOString().split('T')[0];
            }
            return null;
          })(),
          notes: JSON.stringify(notesData),
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          await loadSessions();
          setNewSession({
            patient_id: '',
            facility_id: '',
            tester_id: '',
            session_date: new Date().toISOString().split('T')[0],
            session_type: 'Facility-based',
            client_type: '',
            test_result: '',
            test_type: '',
            pre_test_counseling: true,
            consent_given: true,
            post_test_counseling: false,
            linkage_referred: false,
            referral_destination: '',
            remarks: '',
          });
          setShowModal(false);
        } else {
          alert(data.message || 'Failed to record HTS session');
        }
      } else {
        const error = await response.json();
        alert(error.message || 'Failed to record HTS session');
      }
    } catch (error) {
      console.error('Error creating HTS session:', error);
      alert('Error creating HTS session');
    }
  };

  const handleCancel = () => {
    setNewSession({
      patient_id: '',
      facility_id: '',
      tester_id: '',
      session_date: new Date().toISOString().split('T')[0],
      session_type: 'Facility-based',
      client_type: '',
      test_result: '',
      test_type: '',
      pre_test_counseling: true,
      consent_given: true,
      post_test_counseling: false,
      linkage_referred: false,
      referral_destination: '',
      remarks: '',
    });
    setShowModal(false);
  };

  const viewSessionDetails = (sessionId) => {
    const session = sessions.find((s) => {
      const sId = s.hts_id || s.id;
      return sId === sessionId;
    });
    if (session) {
      setSelectedSession(session);
      setShowDetailsModal(true);
    }
  };

  const handleEditSession = async (sessionId) => {
    try {
      const token = getAuthToken();
      if (!token) {
        alert('Please log in to edit HTS sessions');
        return;
      }

      // Fetch the latest session data from the API
      const response = await fetch(`${API_URL}/hts-sessions/${sessionId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.session) {
          const session = data.session;
          
          console.log('Fetched session data:', session);
          
          // Parse notes if available
          let notesData = {};
          try {
            if (session.notes) {
              notesData = JSON.parse(session.notes);
              console.log('Parsed notes data:', notesData);
            }
          } catch (e) {
            console.error('Error parsing notes:', e);
          }

          // Format date for input field (YYYY-MM-DD)
          const formatDate = (dateString) => {
            if (!dateString) {
              console.log('Date string is empty/null');
              return '';
            }
            console.log('Formatting date:', dateString, typeof dateString);
            // If already in YYYY-MM-DD format, return as is
            if (typeof dateString === 'string' && dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
              console.log('Date already in correct format');
              return dateString;
            }
            // Try to parse and format
            try {
              // Handle Date objects
              let date;
              if (dateString instanceof Date) {
                date = dateString;
              } else {
                date = new Date(dateString);
              }
              if (!isNaN(date.getTime())) {
                const formatted = date.toISOString().split('T')[0];
                console.log('Formatted date:', formatted);
                return formatted;
              }
            } catch (e) {
              console.error('Error formatting date:', e, dateString);
            }
            console.log('Returning empty date string');
            return '';
          };

          // Map test_result from database values to frontend values
          const mapTestResult = (result) => {
            console.log('Mapping test result:', result, typeof result);
            if (!result || result === '' || result === null || result === undefined) {
              console.log('Test result is empty, returning empty string');
              return '';
            }
            const lowerResult = String(result).toLowerCase().trim();
            console.log('Lower result:', lowerResult);
            if (lowerResult === 'positive' || lowerResult === 'reactive') {
              return 'Positive';
            } else if (lowerResult === 'negative' || lowerResult === 'non-reactive') {
              return 'Non-reactive';
            } else if (lowerResult === 'indeterminate') {
              return 'Indeterminate';
            }
            // Return capitalized version if it matches one of our options
            const capitalized = String(result).charAt(0).toUpperCase() + String(result).slice(1);
            if (['Positive', 'Reactive', 'Non-reactive', 'Indeterminate'].includes(capitalized)) {
              return capitalized;
            }
            console.log('No match found, returning original:', result);
            return String(result);
          };

          const editData = {
            hts_id: session.hts_id || session.id,
            patient_id: session.patient_id,
            facility_id: session.facility_id,
            tester_id: session.tester_id,
            test_date: formatDate(session.test_date),
            test_result: mapTestResult(session.test_result),
            test_type: session.test_type || notesData.session_type || 'Facility-based',
            pre_test_counseling: session.pre_test_counseling === 1 || session.pre_test_counseling === true,
            post_test_counseling: session.post_test_counseling === 1 || session.post_test_counseling === true,
            linked_to_care: session.linked_to_care === 1 || session.linked_to_care === true,
            care_link_date: formatDate(session.care_link_date),
            notes: (notesData.remarks !== null && notesData.remarks !== undefined) ? notesData.remarks : '',
            client_type: notesData.client_type || '',
            consent_given: notesData.consent_given === true || notesData.consent_given === 1,
            referral_destination: notesData.referral_destination || '',
          };

          console.log('Setting edit session data:', editData);
          setEditSession(editData);
          setShowEditModal(true);
        } else {
          alert('Failed to load session data');
        }
      } else {
        const error = await response.json();
        alert(error.message || 'Failed to load session data');
      }
    } catch (error) {
      console.error('Error loading session for edit:', error);
      alert('Error loading session data');
    }
  };

  const handleUpdateSession = async (e) => {
    e.preventDefault();
    if (!editSession) return;

    setEditLoading(true);

    try {
      const token = getAuthToken();
      if (!token) {
        alert('Please log in to update HTS sessions');
        setEditLoading(false);
        return;
      }

      // Map test_result from frontend values to database values
      const mapTestResultToDb = (result) => {
        if (!result) return '';
        const lowerResult = result.toLowerCase();
        if (lowerResult === 'positive' || lowerResult === 'reactive') {
          return 'positive';
        } else if (lowerResult === 'negative' || lowerResult === 'non-reactive') {
          return 'negative';
        } else if (lowerResult === 'indeterminate') {
          return 'indeterminate';
        }
        return result.toLowerCase();
      };

      // Prepare notes with additional fields
      const notesData = {
        session_type: editSession.test_type,
        client_type: editSession.client_type || null,
        consent_given: editSession.consent_given,
        referral_destination: editSession.referral_destination || null,
        remarks: editSession.notes || null,
      };

      const response = await fetch(`${API_URL}/hts-sessions/${editSession.hts_id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          test_date: editSession.test_date,
          test_result: mapTestResultToDb(editSession.test_result),
          test_type: editSession.test_type,
          pre_test_counseling: editSession.pre_test_counseling,
          post_test_counseling: editSession.post_test_counseling,
          linked_to_care: editSession.linked_to_care,
          care_link_date: editSession.linked_to_care && !editSession.care_link_date 
            ? editSession.test_date 
            : editSession.care_link_date,
          notes: JSON.stringify(notesData),
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          await loadSessions();
          setShowEditModal(false);
          setEditSession(null);
        } else {
          alert(data.message || 'Failed to update HTS session');
        }
      } else {
        const error = await response.json();
        alert(error.message || 'Failed to update HTS session');
      }
    } catch (error) {
      console.error('Error updating HTS session:', error);
      alert('Error updating HTS session');
    } finally {
      setEditLoading(false);
    }
  };

  // Styles
  const styles = {
    pageContainer: {
      padding: '20px',
      fontFamily: 'Arial, sans-serif',
      backgroundColor: '#f5f5f5',
      minHeight: '100vh',
    },
    card: {
      backgroundColor: 'white',
      borderRadius: '8px',
      boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
      overflow: 'hidden',
    },
    cardHeader: {
      padding: '15px 20px',
    },
    searchFilterContainer: {
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
    },
    searchInput: {
      width: '100%',
      padding: '8px 12px',
      border: '1px solid #ddd',
      borderRadius: '4px',
      fontSize: '14px',
    },
    filterSelect: {
      width: '100%',
      maxWidth: '200px',
      padding: '8px 12px',
      border: '1px solid #ddd',
      borderRadius: '4px',
      fontSize: '14px',
      backgroundColor: 'white',
    },
    cardBody: {
      padding: '0',
    },
    sessionCard: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '15px 20px',
      borderBottom: '1px solid #eee',
    },
    sessionInfo: {
      flex: 1,
    },
    patientName: {
      margin: '0 0 10px 0',
      fontSize: '16px',
      fontWeight: 'bold',
      color: '#333',
    },
    patientMeta: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '15px',
      fontSize: '14px',
      color: '#666',
    },
    metaItem: {
      display: 'flex',
      alignItems: 'center',
    },
    sessionActions: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
    },
    badge: {
      padding: '4px 8px',
      borderRadius: '4px',
      fontSize: '12px',
      fontWeight: 'bold',
      textTransform: 'uppercase',
    },
    badgePositive: {
      backgroundColor: '#f8d7da',
      color: '#721c24',
    },
    badgeNegative: {
      backgroundColor: '#d4edda',
      color: '#155724',
    },
    viewButton: {
      backgroundColor: '#007bff',
      color: 'white',
      border: 'none',
      padding: '6px 12px',
      borderRadius: '4px',
      fontSize: '12px',
      cursor: 'pointer',
    },
    modalOverlay: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
      padding: '20px',
      overflowY: 'auto',
      overflowX: 'hidden',
    },
    modalContent: {
      backgroundColor: 'white',
      borderRadius: '8px',
      width: '90%',
      maxWidth: '600px',
      maxHeight: 'calc(100vh - 40px)',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      position: 'relative',
      margin: 'auto',
      boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)',
    },
    modalHeader: {
      padding: '15px 20px',
      borderBottom: '1px solid #eee',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexShrink: 0,
      backgroundColor: 'white',
      position: 'sticky',
      top: 0,
      zIndex: 10,
    },
    modalTitle: {
      margin: 0,
      fontSize: '18px',
      fontWeight: 'bold',
    },
    modalClose: {
      background: '#f5f5f5',
      border: '1px solid #ddd',
      fontSize: '24px',
      cursor: 'pointer',
      color: '#333',
      fontWeight: 'bold',
      padding: '0',
      width: '36px',
      height: '36px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: '4px',
      transition: 'all 0.2s',
      lineHeight: '1',
    },
    modalBody: {
      padding: '20px',
      overflowY: 'auto',
      flex: 1,
      minHeight: 0,
      maxHeight: 'calc(90vh - 140px)', // Reserve space for header and footer
    },
    formGroup: {
      marginBottom: '15px',
    },
    formRow: {
      display: 'flex',
      gap: '15px',
      marginBottom: '15px',
    },
    formGroupHalf: {
      flex: 1,
      marginBottom: '15px',
    },
    label: {
      display: 'block',
      marginBottom: '5px',
      fontSize: '14px',
      fontWeight: 'bold',
    },
    input: {
      width: '100%',
      padding: '8px 12px',
      border: '1px solid #ddd',
      borderRadius: '4px',
      fontSize: '14px',
    },
    select: {
      width: '100%',
      padding: '8px 12px',
      border: '1px solid #ddd',
      borderRadius: '4px',
      fontSize: '14px',
      backgroundColor: 'white',
    },
    checkboxGroup: {
      display: 'flex',
      alignItems: 'center',
      marginBottom: '10px',
    },
    checkbox: {
      marginRight: '8px',
    },
    textarea: {
      width: '100%',
      padding: '8px 12px',
      border: '1px solid #ddd',
      borderRadius: '4px',
      fontSize: '14px',
      minHeight: '80px',
      resize: 'vertical',
    },
    modalFooter: {
      padding: '15px 20px',
      borderTop: '1px solid #eee',
      display: 'flex',
      justifyContent: 'flex-end',
      gap: '10px',
      flexShrink: 0,
      backgroundColor: 'white',
      position: 'sticky',
      bottom: 0,
      zIndex: 10,
    },
    cancelButton: {
      padding: '10px 20px',
      border: '1px solid #ddd',
      backgroundColor: 'white',
      borderRadius: '4px',
      fontSize: '14px',
      cursor: 'pointer',
      fontWeight: '500',
      minWidth: '80px',
    },
    saveButton: {
      padding: '10px 20px',
      border: 'none',
      backgroundColor: '#007bff',
      color: 'white',
      borderRadius: '4px',
      fontSize: '14px',
      cursor: 'pointer',
      fontWeight: '500',
      minWidth: '100px',
    },
    detailsGroup: {
      marginBottom: '15px',
    },
    detailsLabel: {
      fontWeight: 'bold',
      fontSize: '14px',
      marginBottom: '5px',
    },
    detailsValue: {
      fontSize: '14px',
      marginBottom: '15px',
      padding: '8px 12px',
      backgroundColor: '#f8f9fa',
      borderRadius: '4px',
    },
  };

  return (
    <div style={styles.pageContainer}>
      {/* Header - Matching Dashboard Style Exactly */}
      <div
        style={{
          marginBottom: '30px',
          background: 'linear-gradient(to right, #D84040, #A31D1D)',
          padding: '30px',
          borderRadius: '12px',
          boxShadow: '0 4px 15px rgba(216, 64, 64, 0.2)',
          marginTop: '80px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <h2
              style={{
                margin: '0 0 5px 0',
                color: 'white',
                fontSize: '24px',
                fontWeight: 'bold',
              }}
            >
              HIV Testing Services (HTS)
            </h2>
            <p style={{ margin: 0, color: '#F8F2DE', fontSize: '16px' }}>
              HIV testing sessions and counseling
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => setShowModal(true)}
              style={{
                padding: '10px 16px',
                background: '#ECDCBF',
                color: '#A31D1D',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                fontWeight: '500',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
              onMouseEnter={(e) => {
                e.target.style.background = '#F8F2DE';
                e.target.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={(e) => {
                e.target.style.background = '#ECDCBF';
                e.target.style.transform = 'translateY(0)';
              }}
            >
              Record HTS Session
            </button>
          </div>
        </div>
      </div>

      {/* Sessions Card */}
      <div style={styles.card}>
        <div style={styles.cardHeader}>
          <div style={styles.searchFilterContainer}>
            <input
              type="text"
              placeholder="Search sessions..."
              style={styles.searchInput}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <select
              style={styles.filterSelect}
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
            >
              <option value="all">All Results</option>
              <option value="Positive">Positive</option>
              <option value="Reactive">Reactive</option>
              <option value="Non-reactive">Non-reactive</option>
            </select>
          </div>
        </div>
        <div style={styles.cardBody}>
          {loading ? (
            <div
              style={{ padding: '20px', textAlign: 'center', color: '#666' }}
            >
              Loading sessions...
            </div>
          ) : filteredSessions.length > 0 ? (
            filteredSessions.map((session) => {
              const sessionId = session.hts_id || session.id;
              const testResult = (session.test_result || '').toLowerCase();
              const isPositive =
                testResult === 'positive' || testResult === 'reactive';

              return (
                <div key={sessionId} style={styles.sessionCard}>
                  <div style={styles.sessionInfo}>
                    <h3 style={styles.patientName}>
                      {session.patient_name || 'N/A'}
                    </h3>
                    <div style={styles.patientMeta}>
                      <div style={styles.metaItem}>
                        📅{' '}
                        {session.test_date
                          ? new Date(session.test_date).toLocaleDateString()
                          : 'N/A'}
                      </div>
                      <div style={styles.metaItem}>
                        🏥{' '}
                        {(() => {
                          try {
                            const notesData = session.notes
                              ? JSON.parse(session.notes)
                              : {};
                            return (
                              notesData.session_type ||
                              session.test_type ||
                              'N/A'
                            );
                          } catch {
                            return session.test_type || 'N/A';
                          }
                        })()}
                      </div>
                      <div style={styles.metaItem}>
                        ✓ Pre-test: {session.pre_test_counseling ? 'Yes' : 'No'}
                      </div>
                      <div style={styles.metaItem}>
                        ✓ Post-test:{' '}
                        {session.post_test_counseling ? 'Yes' : 'No'}
                      </div>
                    </div>
                  </div>
                  <div style={styles.sessionActions}>
                    <span
                      style={{
                        ...styles.badge,
                        ...(isPositive
                          ? styles.badgePositive
                          : styles.badgeNegative),
                      }}
                    >
                      {session.test_result
                        ? session.test_result.charAt(0).toUpperCase() +
                          session.test_result.slice(1)
                        : 'N/A'}
                    </span>
                    <button
                      style={styles.viewButton}
                      onClick={() => viewSessionDetails(sessionId)}
                    >
                      View
                    </button>
                    <button
                      style={{
                        ...styles.viewButton,
                        backgroundColor: '#ffc107',
                        marginLeft: '8px',
                      }}
                      onClick={() => handleEditSession(sessionId)}
                    >
                      Edit
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div
              style={{ padding: '20px', textAlign: 'center', color: '#666' }}
            >
              {sessions.length === 0
                ? 'No HTS sessions found. If you just created a session, try refreshing the page. Check browser console (F12) for API response details.'
                : `No sessions match your filters. Showing ${sessions.length} total session(s).`}
            </div>
          )}
        </div>
      </div>

      {/* Add Session Modal */}
      {showModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>Record HTS Session</h2>
              <button
                style={styles.modalClose}
                onClick={() => setShowModal(false)}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = '#f0f0f0';
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = 'transparent';
                }}
                title="Close"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="patient_id">
                    Patient <span style={{ color: 'red' }}>*</span>
                  </label>
                  <select
                    id="patient_id"
                    name="patient_id"
                    value={newSession.patient_id}
                    onChange={handleInputChange}
                    style={styles.select}
                    required
                  >
                    <option value="">Select Patient</option>
                    {patients.map((p) => (
                      <option
                        key={p.patient_id || p.id}
                        value={p.patient_id || p.id}
                      >
                        {p.patient_name ||
                          `${p.first_name || p.firstName} ${
                            p.last_name || p.lastName
                          }`}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={styles.formRow}>
                  <div style={styles.formGroupHalf}>
                    <label style={styles.label} htmlFor="session_date">
                      Session Date <span style={{ color: 'red' }}>*</span>
                    </label>
                    <input
                      type="date"
                      id="session_date"
                      name="session_date"
                      value={newSession.session_date}
                      onChange={handleInputChange}
                      style={styles.input}
                      required
                    />
                  </div>
                  <div style={styles.formGroupHalf}>
                    <label style={styles.label} htmlFor="session_type">
                      Session Type <span style={{ color: 'red' }}>*</span>
                    </label>
                    <select
                      id="session_type"
                      name="session_type"
                      value={newSession.session_type}
                      onChange={handleInputChange}
                      style={styles.select}
                      required
                    >
                      <option value="Facility-based">Facility-based</option>
                      <option value="Community-based">Community-based</option>
                      <option value="Mobile">Mobile</option>
                      <option value="Home">Home</option>
                    </select>
                  </div>
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="facility_id">
                    MyHubCares Branch <span style={{ color: 'red' }}>*</span>
                  </label>
                  <select
                    id="facility_id"
                    name="facility_id"
                    value={newSession.facility_id}
                    onChange={handleInputChange}
                    style={styles.select}
                    required
                  >
                    <option value="">Select MyHubCares Branch</option>
                    {facilities.map((f) => (
                      <option
                        key={f.facility_id || f.id}
                        value={f.facility_id || f.id}
                      >
                        {f.facility_name || f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="tester_id">
                    Tester/Counselor <span style={{ color: 'red' }}>*</span>
                  </label>
                  <select
                    id="tester_id"
                    name="tester_id"
                    value={newSession.tester_id}
                    onChange={handleInputChange}
                    style={styles.select}
                    required
                  >
                    <option value="">Select Tester/Counselor</option>
                    {physicians.map((p) => (
                      <option
                        key={p.user_id || p.id}
                        value={p.user_id || p.id}
                      >
                        {p.full_name ||
                          `${p.first_name || ''} ${p.last_name || ''}`.trim() ||
                          p.name ||
                          'N/A'}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="client_type">
                    Client Type
                  </label>
                  <select
                    id="client_type"
                    name="client_type"
                    value={newSession.client_type}
                    onChange={handleInputChange}
                    style={styles.select}
                  >
                    <option value="">Select Type</option>
                    {clientTypes.map((ct) => (
                      <option
                        key={ct.client_type_id || ct.id}
                        value={ct.client_type_id || ct.id}
                      >
                        {ct.type_name || ct.name}
                      </option>
                    ))}
                    <option value="msm">Males Having Sex With Males</option>
                    <option value="rfsw">Registered Female Sex Worker</option>
                    <option value="ffsw">Freelance Female Sex Worker</option>
                    <option value="transgender">Transgender</option>
                    <option value="drug_users">Drug Users</option>
                    <option value="pwid">Person Who Inject Drugs (PWID)</option>
                    <option value="pregnant">Pregnant</option>
                    <option value="tb_clients">TB Clients</option>
                    <option value="others">Others</option>
                  </select>
                </div>

                <h4>Pre-Test Counseling</h4>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="pre_test_counseling"
                    name="pre_test_counseling"
                    checked={newSession.pre_test_counseling}
                    onChange={handleInputChange}
                    style={styles.checkbox}
                  />
                  <label htmlFor="pre_test_counseling">
                    Pre-test counseling provided
                  </label>
                </div>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="consent_given"
                    name="consent_given"
                    checked={newSession.consent_given}
                    onChange={handleInputChange}
                    style={styles.checkbox}
                  />
                  <label htmlFor="consent_given">
                    Informed consent obtained
                  </label>
                </div>

                <h4>Test Results</h4>
                <div style={styles.formGroup}>
                  <select
                    id="test_result"
                    name="test_result"
                    value={newSession.test_result}
                    onChange={handleInputChange}
                    style={styles.select}
                    required
                  >
                    <option value="">Select Result</option>
                    <option value="Non-reactive">Non-reactive</option>
                    <option value="Reactive">Reactive</option>
                    <option value="Positive">Positive</option>
                    <option value="Indeterminate">Indeterminate</option>
                  </select>
                </div>

                <h4>Post-Test</h4>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="post_test_counseling"
                    name="post_test_counseling"
                    checked={newSession.post_test_counseling}
                    onChange={handleInputChange}
                    style={styles.checkbox}
                  />
                  <label htmlFor="post_test_counseling">
                    Post-test counseling provided
                  </label>
                </div>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="linkage_referred"
                    name="linkage_referred"
                    checked={newSession.linkage_referred}
                    onChange={handleInputChange}
                    style={styles.checkbox}
                  />
                  <label htmlFor="linkage_referred">
                    Referred for linkage to care
                  </label>
                </div>
                {newSession.linkage_referred && (
                  <div style={styles.formGroup}>
                    <label style={styles.label} htmlFor="referral_destination">
                      Referral Destination
                    </label>
                    <input
                      type="text"
                      id="referral_destination"
                      name="referral_destination"
                      value={newSession.referral_destination}
                      onChange={handleInputChange}
                      placeholder="e.g., ART Clinic"
                      style={styles.input}
                    />
                  </div>
                )}

                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="remarks">
                    Remarks
                  </label>
                  <textarea
                    id="remarks"
                    name="remarks"
                    value={newSession.remarks}
                    onChange={handleInputChange}
                    style={styles.textarea}
                    rows="3"
                  />
                </div>
              </div>
              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.cancelButton}
                  onClick={handleCancel}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.saveButton}>
                  Save Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Session Details Modal */}
      {showDetailsModal && selectedSession && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>HTS Session Details</h2>
              <button
                style={styles.modalClose}
                onClick={() => setShowDetailsModal(false)}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = '#f0f0f0';
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = 'transparent';
                }}
                title="Close"
              >
                &times;
              </button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.detailsGroup}>
                <div style={styles.detailsLabel}>Patient Name</div>
                <div style={styles.detailsValue}>
                  {selectedSession.patient_name || 'N/A'}
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.formGroupHalf}>
                  <div style={styles.detailsLabel}>Session Date</div>
                  <div style={styles.detailsValue}>
                    {selectedSession.test_date
                      ? new Date(selectedSession.test_date).toLocaleDateString()
                      : 'N/A'}
                  </div>
                </div>
                <div style={styles.formGroupHalf}>
                  <div style={styles.detailsLabel}>Session Type</div>
                  <div style={styles.detailsValue}>
                    {(() => {
                      try {
                        const notesData = selectedSession.notes
                          ? JSON.parse(selectedSession.notes)
                          : {};
                        return (
                          notesData.session_type ||
                          selectedSession.test_type ||
                          'N/A'
                        );
                      } catch {
                        return selectedSession.test_type || 'N/A';
                      }
                    })()}
                  </div>
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.formGroupHalf}>
                  <div style={styles.detailsLabel}>MyHubCares Branch</div>
                  <div style={styles.detailsValue}>
                    {selectedSession.facility_name || 'N/A'}
                  </div>
                </div>
                <div style={styles.formGroupHalf}>
                  <div style={styles.detailsLabel}>Tester</div>
                  <div style={styles.detailsValue}>
                    {selectedSession.tester_name || 'N/A'}
                  </div>
                </div>
              </div>

              <h4>Counseling & Consent</h4>
              <div style={styles.checkboxGroup}>
                <input
                  type="checkbox"
                  checked={selectedSession.pre_test_counseling || false}
                  disabled
                  style={styles.checkbox}
                />
                <label>Pre-test counseling provided</label>
              </div>
              <div style={styles.checkboxGroup}>
                <input
                  type="checkbox"
                  checked={(() => {
                    try {
                      const notesData = selectedSession.notes
                        ? JSON.parse(selectedSession.notes)
                        : {};
                      return notesData.consent_given || false;
                    } catch {
                      return false;
                    }
                  })()}
                  disabled
                  style={styles.checkbox}
                />
                <label>Informed consent obtained</label>
              </div>

              <h4>Test Results</h4>
              <div style={styles.detailsGroup}>
                <div style={styles.detailsLabel}>Result</div>
                <div style={styles.detailsValue}>
                  {selectedSession.test_result
                    ? selectedSession.test_result.charAt(0).toUpperCase() +
                      selectedSession.test_result.slice(1)
                    : 'N/A'}
                </div>
              </div>

              <h4>Post-Test & Linkage</h4>
              <div style={styles.checkboxGroup}>
                <input
                  type="checkbox"
                  checked={selectedSession.post_test_counseling || false}
                  disabled
                  style={styles.checkbox}
                />
                <label>Post-test counseling provided</label>
              </div>
              <div style={styles.checkboxGroup}>
                <input
                  type="checkbox"
                  checked={selectedSession.linked_to_care || false}
                  disabled
                  style={styles.checkbox}
                />
                <label>Referred for linkage to care</label>
              </div>
              {(() => {
                try {
                  const notesData = selectedSession.notes
                    ? JSON.parse(selectedSession.notes)
                    : {};
                  if (notesData.referral_destination) {
                    return (
                      <div style={styles.detailsGroup}>
                        <div style={styles.detailsLabel}>
                          Referral Destination
                        </div>
                        <div style={styles.detailsValue}>
                          {notesData.referral_destination}
                        </div>
                      </div>
                    );
                  }
                } catch {}
                return null;
              })()}

              {(() => {
                try {
                  const notesData = selectedSession.notes
                    ? JSON.parse(selectedSession.notes)
                    : {};
                  if (notesData.remarks) {
                    return (
                      <div style={styles.detailsGroup}>
                        <div style={styles.detailsLabel}>Remarks</div>
                        <div style={styles.detailsValue}>
                          {notesData.remarks}
                        </div>
                      </div>
                    );
                  }
                } catch {
                  if (selectedSession.notes) {
                    return (
                      <div style={styles.detailsGroup}>
                        <div style={styles.detailsLabel}>Remarks</div>
                        <div style={styles.detailsValue}>
                          {selectedSession.notes}
                        </div>
                      </div>
                    );
                  }
                }
                return null;
              })()}
            </div>
            <div style={styles.modalFooter}>
              <button
                type="button"
                style={{
                  ...styles.viewButton,
                  backgroundColor: '#ffc107',
                }}
                onClick={() => {
                  setShowDetailsModal(false);
                  if (selectedSession) {
                    handleEditSession(selectedSession.hts_id || selectedSession.id);
                  }
                }}
              >
                Edit
              </button>
              <button
                type="button"
                style={styles.cancelButton}
                onClick={() => setShowDetailsModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Session Modal */}
      {showEditModal && editSession && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>Edit HTS Session</h2>
              <button
                style={styles.modalClose}
                onClick={() => {
                  setShowEditModal(false);
                  setEditSession(null);
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = '#f0f0f0';
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = 'transparent';
                }}
                title="Close"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleUpdateSession}>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="edit_test_date">
                    Test Date <span style={{ color: 'red' }}>*</span>
                  </label>
                  <input
                    type="date"
                    id="edit_test_date"
                    value={editSession.test_date}
                    onChange={(e) => setEditSession({ ...editSession, test_date: e.target.value })}
                    style={styles.input}
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="edit_test_result">
                    Test Result <span style={{ color: 'red' }}>*</span>
                  </label>
                  <select
                    id="edit_test_result"
                    value={editSession.test_result}
                    onChange={(e) => {
                      const newResult = e.target.value;
                      const isPositive = newResult === 'positive' || newResult === 'Positive' || newResult === 'Reactive';
                      setEditSession({ 
                        ...editSession, 
                        test_result: newResult,
                        linked_to_care: isPositive ? true : editSession.linked_to_care,
                        care_link_date: isPositive && !editSession.care_link_date 
                          ? (editSession.test_date || new Date().toISOString().split('T')[0])
                          : editSession.care_link_date
                      });
                    }}
                    style={styles.select}
                    required
                  >
                    <option value="">Select Result</option>
                    <option value="Non-reactive">Non-reactive</option>
                    <option value="Reactive">Reactive</option>
                    <option value="Positive">Positive</option>
                    <option value="Indeterminate">Indeterminate</option>
                  </select>
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="edit_test_type">
                    Session Type
                  </label>
                  <select
                    id="edit_test_type"
                    value={editSession.test_type}
                    onChange={(e) => setEditSession({ ...editSession, test_type: e.target.value })}
                    style={styles.select}
                  >
                    <option value="Facility-based">Facility-based</option>
                    <option value="Community-based">Community-based</option>
                    <option value="Mobile">Mobile</option>
                    <option value="Home">Home</option>
                  </select>
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="edit_client_type">
                    Client Type
                  </label>
                  <select
                    id="edit_client_type"
                    value={editSession.client_type}
                    onChange={(e) => setEditSession({ ...editSession, client_type: e.target.value })}
                    style={styles.select}
                  >
                    <option value="">Select Type</option>
                    {clientTypes.map((ct) => (
                      <option
                        key={ct.client_type_id || ct.id}
                        value={ct.client_type_id || ct.id}
                      >
                        {ct.type_name || ct.name}
                      </option>
                    ))}
                    <option value="msm">Males Having Sex With Males</option>
                    <option value="rfsw">Registered Female Sex Worker</option>
                    <option value="ffsw">Freelance Female Sex Worker</option>
                    <option value="transgender">Transgender</option>
                    <option value="drug_users">Drug Users</option>
                    <option value="pwid">Person Who Inject Drugs (PWID)</option>
                    <option value="pregnant">Pregnant</option>
                    <option value="tb_clients">TB Clients</option>
                    <option value="others">Others</option>
                  </select>
                </div>
                <h4>Pre-Test Counseling</h4>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="edit_pre_test_counseling"
                    checked={editSession.pre_test_counseling}
                    onChange={(e) => setEditSession({ ...editSession, pre_test_counseling: e.target.checked })}
                    style={styles.checkbox}
                  />
                  <label htmlFor="edit_pre_test_counseling">
                    Pre-test counseling provided
                  </label>
                </div>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="edit_consent_given"
                    checked={editSession.consent_given}
                    onChange={(e) => setEditSession({ ...editSession, consent_given: e.target.checked })}
                    style={styles.checkbox}
                  />
                  <label htmlFor="edit_consent_given">
                    Informed consent obtained
                  </label>
                </div>
                <h4>Post-Test</h4>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="edit_post_test_counseling"
                    checked={editSession.post_test_counseling}
                    onChange={(e) => setEditSession({ ...editSession, post_test_counseling: e.target.checked })}
                    style={styles.checkbox}
                  />
                  <label htmlFor="edit_post_test_counseling">
                    Post-test counseling provided
                  </label>
                </div>
                <div style={styles.checkboxGroup}>
                  <input
                    type="checkbox"
                    id="edit_linked_to_care"
                    checked={editSession.linked_to_care}
                    onChange={(e) => setEditSession({ ...editSession, linked_to_care: e.target.checked })}
                    style={styles.checkbox}
                  />
                  <label htmlFor="edit_linked_to_care">
                    Linked to care
                  </label>
                </div>
                {editSession.linked_to_care && (
                  <div style={styles.formGroup}>
                    <label style={styles.label} htmlFor="edit_care_link_date">
                      Care Link Date
                    </label>
                    <input
                      type="date"
                      id="edit_care_link_date"
                      value={editSession.care_link_date || editSession.test_date || ''}
                      onChange={(e) => setEditSession({ ...editSession, care_link_date: e.target.value })}
                      style={styles.input}
                    />
                  </div>
                )}
                {editSession.linked_to_care && (
                  <div style={styles.formGroup}>
                    <label style={styles.label} htmlFor="edit_referral_destination">
                      Referral Destination
                    </label>
                    <input
                      type="text"
                      id="edit_referral_destination"
                      value={editSession.referral_destination}
                      onChange={(e) => setEditSession({ ...editSession, referral_destination: e.target.value })}
                      placeholder="e.g., ART Clinic"
                      style={styles.input}
                    />
                  </div>
                )}
                <div style={styles.formGroup}>
                  <label style={styles.label} htmlFor="edit_notes">
                    Notes/Remarks
                  </label>
                  <textarea
                    id="edit_notes"
                    value={editSession.notes || ''}
                    onChange={(e) => setEditSession({ ...editSession, notes: e.target.value })}
                    style={styles.textarea}
                    rows="3"
                  />
                </div>
              </div>
              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.cancelButton}
                  onClick={() => {
                    setShowEditModal(false);
                    setEditSession(null);
                  }}
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  style={styles.saveButton}
                  disabled={editLoading}
                >
                  {editLoading ? 'Updating...' : 'Update Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default HTSSessions;

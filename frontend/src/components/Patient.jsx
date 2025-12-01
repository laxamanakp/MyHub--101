import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Search,
  Filter,
  AlertCircle,
  User,
  Edit,
  Trash2,
  Eye,
  Activity,
  TrendingUp,
  Calendar,
  Phone,
  Mail,
  MapPin,
  Grid,
  List,
} from 'lucide-react';
import { API_BASE_URL } from '../config/api';

const API_URL = 'http://localhost:5000/api';

const Patients = () => {
  const [patients, setPatients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [genderFilter, setGenderFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [showArpaModal, setShowArpaModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addPatientStep, setAddPatientStep] = useState(1);
  const [addPatientErrors, setAddPatientErrors] = useState({});
  const [modalType, setModalType] = useState('view');
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [newPatient, setNewPatient] = useState({
    firstName: '',
    middleName: '',
    lastName: '',
    suffix: '',
    dateOfBirth: '',
    gender: '',
    civilStatus: '',
    nationality: 'Filipino',
    phone: '',
    email: '',
    city: '',
    province: '',
    philhealthNo: '',
    motherName: '',
    fatherName: '',
    birthOrder: '',
    branch: '',
    // Account Setup
    username: '',
    password: '',
    confirmPassword: '',
    termsConsent: false,
    dataConsent: false,
    smsConsent: false,
  });
  const [addPatientConfirmation, setAddPatientConfirmation] = useState({
    uic: '',
    username: '',
    branch: '',
  });
  const [facilities, setFacilities] = useState([]);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' or 'list'
  const [userRole, setUserRole] = useState(null);
  const [arpaScores, setArpaScores] = useState([]);
  const [arpaLoading, setArpaLoading] = useState(false);

  // Get token from localStorage
  const getAuthToken = () => {
    return localStorage.getItem('token');
  };

  // Get current user role (used to control ARPA visibility)
  useEffect(() => {
    const fetchUserRole = async () => {
      try {
        // Prefer cached user object if available
        const userStr = localStorage.getItem('user');
        if (userStr) {
          const user = JSON.parse(userStr);
          if (user?.role) {
            setUserRole(user.role);
            return;
          }
        }

        const token = getAuthToken();
        if (!token) return;

        const response = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.ok) {
          const data = await response.json();
          if (data.success && data.user?.role) {
            setUserRole(data.user.role);
          }
        }
      } catch (error) {
        console.error('Error fetching user role for Patients:', error);
      }
    };

    fetchUserRole();
  }, []);

  // Fetch patients from API
  const fetchPatients = async () => {
    try {
      setLoading(true);
      const token = getAuthToken();

      if (!token) {
        setToast({
          message: 'Please login to view patients',
          type: 'error',
        });
        return;
      }

      const response = await fetch(`${API_URL}/patients`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (data.success) {
        // Map API data to frontend format
        const mappedPatients = data.patients.map((patient) => ({
          id: patient.patient_id,
          firstName: patient.first_name,
          middleName: patient.middle_name || '',
          lastName: patient.last_name,
          suffix: patient.suffix || '',
          dateOfBirth: formatDate(patient.birth_date),
          age: calculateAge(patient.birth_date),
          gender: patient.sex,
          phone: patient.contact_phone,
          email: patient.email,
          address: patient.current_address
            ? JSON.parse(patient.current_address)
            : {
                city: patient.current_city,
                province: patient.current_province,
              },
          city: patient.current_city,
          uic: patient.uic,
          philhealthNo: patient.philhealth_no,
          civilStatus: patient.civil_status,
          nationality: patient.nationality,
          facilityName: patient.facility_name,
          riskLevel: 'LOW', // TODO: Calculate from actual data
          lastVisit: patient.updated_at
            ? formatDate(patient.updated_at)
            : 'N/A',
          nextAppointment: 'N/A', // TODO: Get from appointments table
          // Mock ARPA data for now
          arpaData: {
            riskLevel: 'LOW',
            compliancePercentage: 94,
            riskComponents: {
              missedMedications: 0,
              missedAppointments: 0,
              labCompliance: 10,
              timeSinceLastVisit: 20,
            },
            recommendations: 'Continue current treatment plan',
            riskTrend: [
              { month: 'May', value: 20 },
              { month: 'Jun', value: 25 },
              { month: 'Jul', value: 30 },
              { month: 'Aug', value: 25 },
              { month: 'Sep', value: 15 },
              { month: 'Oct', value: 10 },
            ],
          },
        }));

        setPatients(mappedPatients);
      } else {
        setToast({
          message: data.message || 'Failed to load patients',
          type: 'error',
        });
      }
    } catch (error) {
      console.error('Error fetching patients:', error);
      setToast({
        message: 'Failed to load patients',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatients();
    fetchFacilities();
  }, []);

  // Fetch facilities for branch selection
  const fetchFacilities = async () => {
    try {
      const token = getAuthToken();
      
      // Fetch facilities - same approach as BranchManagement
      const response = await fetch(`${API_URL}/facilities?is_active=1`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : undefined,
        },
      });

      const data = await response.json();
      
      if (data.success && Array.isArray(data.data)) {
        // Map facilities to match the expected format
        const mappedFacilities = data.data.map((facility) => ({
          facility_id: facility.facility_id,
          facility_name: facility.facility_name,
          facility_type: facility.facility_type,
          address: facility.address,
          contact_number: facility.contact_number,
          email: facility.email,
          region_id: facility.region_id,
          region_name: facility.region_name,
          region_code: facility.region_code,
        }));
        setFacilities(mappedFacilities);
      } else {
        console.error('Invalid response structure:', data);
        setFacilities([]);
      }
    } catch (error) {
      console.error('Error fetching facilities:', error);
      setFacilities([]);
    }
  };

  // Auto-hide toast after 3 seconds
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const formatDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: '2-digit',
      day: '2-digit',
      year: 'numeric',
    });
  };

  const calculateAge = (dateOfBirth) => {
    const today = new Date();
    const birthDate = new Date(dateOfBirth);
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (
      monthDiff < 0 ||
      (monthDiff === 0 && today.getDate() < birthDate.getDate())
    ) {
      age--;
    }
    return age;
  };

  const handleViewPatient = (patient) => {
    setSelectedPatient(patient);
    setModalType('view');
    setShowModal(true);
  };

  const handleAddPatient = () => {
    // Reset form
    setNewPatient({
      firstName: '',
      middleName: '',
      lastName: '',
      suffix: '',
      dateOfBirth: '',
      gender: '',
      civilStatus: '',
      nationality: 'Filipino',
      phone: '',
      email: '',
      city: '',
      province: '',
      philhealthNo: '',
      motherName: '',
      fatherName: '',
      birthOrder: '',
      branch: '',
      username: '',
      password: '',
      confirmPassword: '',
      termsConsent: false,
      dataConsent: false,
      smsConsent: false,
    });
    setAddPatientStep(1);
    setAddPatientErrors({});
    setAddPatientConfirmation({
      uic: '',
      username: '',
      branch: '',
    });
    setShowAddModal(true);
  };

  const validateAddPatientStep = (step) => {
    const newErrors = {};

    if (step === 1) {
      if (!newPatient.firstName) newErrors.firstName = 'First name is required';
      if (!newPatient.lastName) newErrors.lastName = 'Last name is required';
      if (!newPatient.dateOfBirth) newErrors.dateOfBirth = 'Date of birth is required';
      if (!newPatient.gender) newErrors.gender = 'Sex is required';
      if (!newPatient.motherName) newErrors.motherName = 'Mother\'s name is required';
      if (!newPatient.fatherName) newErrors.fatherName = 'Father\'s name is required';
      if (!newPatient.birthOrder) newErrors.birthOrder = 'Birth order is required';
      if (newPatient.birthOrder && (isNaN(newPatient.birthOrder) || parseInt(newPatient.birthOrder) < 1))
        newErrors.birthOrder = 'Birth order must be a number greater than 0';
    } else if (step === 2) {
      if (!newPatient.branch) newErrors.branch = 'Please select a facility/branch';
    } else if (step === 3) {
      if (!newPatient.username) newErrors.username = 'Username is required';
      if (newPatient.username.length < 4)
        newErrors.username = 'Username must be at least 4 characters';
      if (newPatient.username.includes(' '))
        newErrors.username = 'Username cannot contain spaces';
      if (!newPatient.password) newErrors.password = 'Password is required';
      if (newPatient.password.length < 6)
        newErrors.password = 'Password must be at least 6 characters';
      if (!newPatient.confirmPassword)
        newErrors.confirmPassword = 'Please confirm your password';
      if (newPatient.password !== newPatient.confirmPassword)
        newErrors.confirmPassword = 'Passwords do not match';
      if (!newPatient.termsConsent)
        newErrors.termsConsent = 'You must agree to the terms and conditions';
      if (!newPatient.dataConsent)
        newErrors.dataConsent = 'You must consent to data processing';
    }

    setAddPatientErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const nextAddPatientStep = () => {
    if (validateAddPatientStep(addPatientStep) && addPatientStep < 4) {
      setAddPatientStep(addPatientStep + 1);
    }
  };

  const previousAddPatientStep = () => {
    if (addPatientStep > 1) {
      setAddPatientStep(addPatientStep - 1);
    }
  };

  const handleEditPatient = (patient) => {
    setSelectedPatient({ ...patient });
    setModalType('edit');
    setShowModal(true);
  };

  const handleDeletePatient = async (patient) => {
    if (
      window.confirm(
        `Are you sure you want to delete ${patient.firstName} ${patient.lastName}?`
      )
    ) {
      try {
        const token = getAuthToken();
        const response = await fetch(`${API_URL}/patients/${patient.id}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = await response.json();

        if (data.success) {
          setToast({
            message: 'Patient deleted successfully.',
            type: 'success',
          });
          fetchPatients(); // Refresh list
        } else {
          setToast({
            message: data.message || 'Failed to delete patient',
            type: 'error',
          });
        }
      } catch (error) {
        console.error('Error deleting patient:', error);
        setToast({
          message: 'Failed to delete patient',
          type: 'error',
        });
      }
    }
  };

  const handleArpaAssessment = (patient) => {
    setSelectedPatient(patient);
    setShowArpaModal(true);
    fetchArpaScoresForPatient(patient.id);
  };

  const fetchArpaScoresForPatient = async (patientId) => {
    try {
      setArpaLoading(true);
      setArpaScores([]);

      const token = getAuthToken();
      if (!token) {
        setToast({
          message: 'Please login to view ARPA scores',
          type: 'error',
        });
        return;
      }

      // Fetch current ARPA score and history in parallel (same pattern as Profile.jsx)
      const [currentRes, historyRes] = await Promise.all([
        fetch(`${API_URL}/arpa/patient/${patientId}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
        fetch(`${API_URL}/arpa/patient/${patientId}/history?limit=10`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
      ]);

      const currentARPAData = await currentRes.json();
      const historyData = await historyRes.json();

      const allScores = [];
      if (currentARPAData.success && currentARPAData.data) {
        allScores.push(currentARPAData.data);
      }
      if (historyData.success && historyData.data) {
        historyData.data.forEach((score) => {
          if (!allScores.find((s) => s.risk_score_id === score.risk_score_id)) {
            allScores.push(score);
          }
        });
      }

      // Sort by calculated_on date (most recent first)
      allScores.sort((a, b) => {
        const dateA = new Date(a.calculated_on || a.arpa_last_calculated || 0);
        const dateB = new Date(b.calculated_on || b.arpa_last_calculated || 0);
        return dateB - dateA;
      });

      setArpaScores(allScores);
    } catch (error) {
      console.error('Error fetching ARPA scores for patient:', error);
      setToast({
        message: 'Failed to load ARPA scores for this patient',
        type: 'error',
      });
      setArpaScores([]);
    } finally {
      setArpaLoading(false);
    }
  };

  const handleSavePatient = async () => {
    // Validate required fields
    if (!selectedPatient.phone || !selectedPatient.email) {
      setToast({
        message: 'Please fill in all required fields',
        type: 'error',
      });
      return;
    }

    try {
      const token = getAuthToken();

      const payload = {
        // Personal information
        first_name: selectedPatient.firstName,
        middle_name: selectedPatient.middleName,
        last_name: selectedPatient.lastName,
        suffix: selectedPatient.suffix,
        birth_date: selectedPatient.dateOfBirth,
        sex: selectedPatient.gender,
        civil_status: selectedPatient.civilStatus,
        nationality: selectedPatient.nationality,

        // Contact information
        contact_phone: selectedPatient.phone,
        email: selectedPatient.email,
        current_city: selectedPatient.city,
        current_province: selectedPatient.address?.province || '',
        philhealth_no: selectedPatient.philhealthNo,
        guardian_name: selectedPatient.guardianName || null,
        guardian_relationship: selectedPatient.guardianRelationship || null,
      };

      const response = await fetch(
        `${API_URL}/patients/${selectedPatient.id}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json();

      if (data.success) {
        setToast({
          message: 'Patient updated successfully.',
          type: 'success',
        });
        setShowModal(false);
        fetchPatients(); // Refresh list
      } else {
        setToast({
          message: data.message || 'Failed to update patient',
          type: 'error',
        });
      }
    } catch (error) {
      console.error('Error updating patient:', error);
      setToast({
        message: 'Failed to update patient',
        type: 'error',
      });
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setSelectedPatient({
      ...selectedPatient,
      [name]: value,
    });
  };

  const handleNewPatientInputChange = (e) => {
    const { name, value } = e.target;
    setNewPatient({
      ...newPatient,
      [name]: value,
    });
  };

  const handleSaveNewPatient = async () => {
    // Validate all steps before submitting
    if (!validateAddPatientStep(1) || !validateAddPatientStep(2) || !validateAddPatientStep(3)) {
      setToast({
        message: 'Please fill in all required fields',
        type: 'error',
      });
      return;
    }

    try {
      const token = getAuthToken();
      const payload = {
        firstName: newPatient.firstName,
        middleName: newPatient.middleName || null,
        lastName: newPatient.lastName,
        suffix: newPatient.suffix || null,
        birthDate: newPatient.dateOfBirth,
        sex: newPatient.gender,
        civilStatus: newPatient.civilStatus || null,
        nationality: newPatient.nationality || 'Filipino',
        contactPhone: newPatient.phone || null,
        email: newPatient.email || null,
        currentCity: newPatient.city || null,
        currentProvince: newPatient.province || null,
        philhealthNo: newPatient.philhealthNo || null,
        motherName: newPatient.motherName,
        fatherName: newPatient.fatherName,
        birthOrder: parseInt(newPatient.birthOrder),
        branch: newPatient.branch,
        // Account setup
        username: newPatient.username,
        password: newPatient.password,
        termsConsent: newPatient.termsConsent,
        dataConsent: newPatient.dataConsent,
        smsConsent: newPatient.smsConsent,
      };

      const response = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (data.success) {
        const payload = data.data || {};
        const selectedFacility = facilities.find(
          (f) => f.facility_id === newPatient.branch
        );

        setAddPatientConfirmation({
          uic: payload.uic || '',
          username: payload.username || newPatient.username,
          branch: selectedFacility
            ? selectedFacility.facility_name
            : 'My Hub Cares',
        });
        setAddPatientStep(4);
        fetchPatients(); // Refresh list
      } else {
        setToast({
          message: data.message || 'Failed to add patient',
          type: 'error',
        });
      }
    } catch (error) {
      console.error('Error adding patient:', error);
      setToast({
        message: 'Failed to add patient',
        type: 'error',
      });
    }
  };

  const getFilteredPatients = () => {
    let filtered = patients;

    if (searchTerm) {
      filtered = filtered.filter(
        (patient) =>
          `${patient.firstName} ${patient.lastName}`
            .toLowerCase()
            .includes(searchTerm.toLowerCase()) ||
          patient.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          patient.phone?.includes(searchTerm) ||
          patient.uic?.includes(searchTerm)
      );
    }

    if (genderFilter !== 'all') {
      filtered = filtered.filter((patient) => {
        // Handle different gender formats
        const patientGender = patient.gender
          ? patient.gender.toLowerCase()
          : '';
        const filterGender = genderFilter.toLowerCase();

        // Check for exact match
        if (patientGender === filterGender) return true;

        // Check for abbreviated format (F/M vs Female/Male)
        if (filterGender === 'female' && patientGender === 'f') return true;
        if (filterGender === 'male' && patientGender === 'm') return true;

        return false;
      });
    }

    return filtered;
  };

  const getRiskLevelColor = (level) => {
    switch (level) {
      case 'LOW':
        return '#28a745'; // Green
      case 'MEDIUM':
        return '#ffc107'; // Yellow
      case 'HIGH':
        return '#dc3545'; // Red
      default:
        return '#6c757d';
    }
  };

  const renderGridView = () => {
    const filteredPatients = getFilteredPatients();

    if (loading) {
      return (
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '15px',
              borderRadius: '50%',
              background: 'white',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                border: '4px solid #e9ecef',
                borderTop: '4px solid #D84040',
                borderRadius: '50%',
                animation: 'spin 1s linear infinite',
              }}
            ></div>
          </div>
          <p style={{ color: '#A31D1D', marginTop: '15px' }}>
            Loading patients...
          </p>
        </div>
      );
    }

    if (filteredPatients.length === 0) {
      return (
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '15px',
              borderRadius: '50%',
              background: 'white',
              marginBottom: '15px',
            }}
          >
            <User size={40} color="#A31D1D" />
          </div>
          <p style={{ color: '#A31D1D' }}>No patients found</p>
        </div>
      );
    }

    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: '20px',
        }}
      >
        {filteredPatients.map((patient) => (
          <div
            key={patient.id}
            style={{
              background: 'white',
              borderRadius: '8px',
              overflow: 'hidden',
              boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
              border: '1px solid #e9ecef',
              transition: 'transform 0.2s, box-shadow 0.2s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'translateY(-5px)';
              e.currentTarget.style.boxShadow = '0 4px 8px rgba(0,0,0,0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 2px 4px rgba(0,0,0,0.05)';
            }}
          >
            <div style={{ padding: '20px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginBottom: '15px',
                }}
              >
                <div
                  style={{
                    width: '50px',
                    height: '50px',
                    borderRadius: '50%',
                    background: '#F8F2DE',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    marginRight: '15px',
                  }}
                >
                  <User size={24} color="#A31D1D" />
                </div>
                <div style={{ flex: 1 }}>
                  <h3
                    style={{
                      margin: 0,
                      color: '#A31D1D',
                      fontSize: '16px',
                      fontWeight: '600',
                    }}
                  >
                    {patient.firstName} {patient.lastName}
                  </h3>
                  <p
                    style={{
                      margin: '3px 0 0 0',
                      color: '#A31D1D',
                      fontSize: '14px',
                    }}
                  >
                    {patient.gender}, {patient.age} years
                  </p>
                </div>
                <div
                  style={{
                    padding: '4px 10px',
                    borderRadius: '20px',
                    background: getRiskLevelColor(patient.riskLevel),
                    color: 'white',
                    fontSize: '12px',
                    fontWeight: 'bold',
                  }}
                >
                  {patient.riskLevel}
                </div>
              </div>

              <div style={{ marginBottom: '15px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    marginBottom: '8px',
                  }}
                >
                  <Phone
                    size={14}
                    color="#A31D1D"
                    style={{ marginRight: '8px' }}
                  />
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    {patient.phone}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    marginBottom: '8px',
                  }}
                >
                  <Mail
                    size={14}
                    color="#A31D1D"
                    style={{ marginRight: '8px' }}
                  />
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    {patient.email}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <MapPin
                    size={14}
                    color="#A31D1D"
                    style={{ marginRight: '8px' }}
                  />
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    {patient.city}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => handleViewPatient(patient)}
                    style={{
                      padding: '8px',
                      background: '#F8F2DE',
                      color: '#A31D1D',
                      border: 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'background 0.2s',
                    }}
                    title="View"
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#F8F2DE';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = '#F8F2DE';
                    }}
                  >
                    <Eye size={16} />
                  </button>
                  {userRole?.toLowerCase() === 'physician' && (
                    <button
                      onClick={() => handleArpaAssessment(patient)}
                      style={{
                        padding: '8px',
                        background: '#F8F2DE',
                        color: '#A31D1D',
                        border: 'none',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'background 0.2s',
                      }}
                      title="ARPA Assessment"
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                    >
                      <Activity size={16} />
                    </button>
                  )}
                  <button
                    onClick={() => handleEditPatient(patient)}
                    style={{
                      padding: '8px',
                      background: '#F8F2DE',
                      color: '#A31D1D',
                      border: 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'background 0.2s',
                    }}
                    title="Edit"
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#F8F2DE';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = '#F8F2DE';
                    }}
                  >
                    <Edit size={16} />
                  </button>
                  <button
                    onClick={() => handleDeletePatient(patient)}
                    style={{
                      padding: '8px',
                      background: '#F8F2DE',
                      color: '#A31D1D',
                      border: 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'background 0.2s',
                    }}
                    title="Delete"
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#F8F2DE';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = '#F8F2DE';
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderListView = () => {
    const filteredPatients = getFilteredPatients();

    if (loading) {
      return (
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '15px',
              borderRadius: '50%',
              background: 'white',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                border: '4px solid #e9ecef',
                borderTop: '4px solid #D84040',
                borderRadius: '50%',
                animation: 'spin 1s linear infinite',
              }}
            ></div>
          </div>
          <p style={{ color: '#A31D1D', marginTop: '15px' }}>
            Loading patients...
          </p>
        </div>
      );
    }

    if (filteredPatients.length === 0) {
      return (
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '15px',
              borderRadius: '50%',
              background: 'white',
              marginBottom: '15px',
            }}
          >
            <User size={40} color="#A31D1D" />
          </div>
          <p style={{ color: '#A31D1D' }}>No patients found</p>
        </div>
      );
    }

    return (
      <div
        style={{
          background: 'white',
          borderRadius: '8px',
          overflow: 'hidden',
          border: '1px solid #e9ecef',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr
              style={{
                background: '#F8F2DE',
                borderBottom: '2px solid #ECDCBF',
              }}
            >
              <th
                style={{
                  padding: '15px',
                  textAlign: 'left',
                  fontSize: '14px',
                  fontWeight: '600',
                  color: '#A31D1D',
                }}
              >
                Patient
              </th>
              <th
                style={{
                  padding: '15px',
                  textAlign: 'left',
                  fontSize: '14px',
                  fontWeight: '600',
                  color: '#A31D1D',
                }}
              >
                Contact
              </th>
              <th
                style={{
                  padding: '15px',
                  textAlign: 'left',
                  fontSize: '14px',
                  fontWeight: '600',
                  color: '#A31D1D',
                }}
              >
                Location
              </th>
              <th
                style={{
                  padding: '15px',
                  textAlign: 'left',
                  fontSize: '14px',
                  fontWeight: '600',
                  color: '#A31D1D',
                }}
              >
                Risk Level
              </th>
              <th
                style={{
                  padding: '15px',
                  textAlign: 'center',
                  fontSize: '14px',
                  fontWeight: '600',
                  color: '#A31D1D',
                }}
              >
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredPatients.map((patient, index) => (
              <tr
                key={patient.id}
                style={{
                  borderBottom:
                    index < filteredPatients.length - 1
                      ? '1px solid #e9ecef'
                      : 'none',
                  transition: 'background 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#F8F2DE';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'white';
                }}
              >
                <td style={{ padding: '15px' }}>
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background: '#F8F2DE',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        marginRight: '12px',
                      }}
                    >
                      <User size={20} color="#A31D1D" />
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: '14px',
                          fontWeight: '600',
                          color: '#A31D1D',
                        }}
                      >
                        {patient.firstName} {patient.lastName}
                      </div>
                      <div style={{ fontSize: '12px', color: '#A31D1D' }}>
                        {patient.gender}, {patient.age} years
                      </div>
                    </div>
                  </div>
                </td>
                <td style={{ padding: '15px' }}>
                  <div
                    style={{
                      fontSize: '14px',
                      color: '#A31D1D',
                      marginBottom: '4px',
                    }}
                  >
                    <Phone
                      size={12}
                      color="#A31D1D"
                      style={{
                        marginRight: '5px',
                        display: 'inline',
                        verticalAlign: 'middle',
                      }}
                    />
                    {patient.phone}
                  </div>
                  <div style={{ fontSize: '14px', color: '#555' }}>
                    <Mail
                      size={12}
                      color="#A31D1D"
                      style={{
                        marginRight: '5px',
                        display: 'inline',
                        verticalAlign: 'middle',
                      }}
                    />
                    {patient.email}
                  </div>
                </td>
                <td style={{ padding: '15px' }}>
                  <div style={{ fontSize: '14px', color: '#555' }}>
                    <MapPin
                      size={12}
                      color="#A31D1D"
                      style={{
                        marginRight: '5px',
                        display: 'inline',
                        verticalAlign: 'middle',
                      }}
                    />
                    {patient.city}
                  </div>
                </td>
                <td style={{ padding: '15px' }}>
                  <div
                    style={{
                      padding: '4px 10px',
                      borderRadius: '20px',
                      background: getRiskLevelColor(patient.riskLevel),
                      color: 'white',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      display: 'inline-block',
                    }}
                  >
                    {patient.riskLevel}
                  </div>
                </td>
                <td style={{ padding: '15px' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <button
                      onClick={() => handleViewPatient(patient)}
                      style={{
                        padding: '6px',
                        background: '#F8F2DE',
                        color: '#A31D1D',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'background 0.2s',
                      }}
                      title="View"
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                    >
                      <Eye size={14} />
                    </button>
                    {userRole?.toLowerCase() === 'physician' && (
                      <button
                        onClick={() => handleArpaAssessment(patient)}
                        style={{
                          padding: '6px',
                          background: '#F8F2DE',
                          color: '#A31D1D',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'background 0.2s',
                        }}
                        title="ARPA Assessment"
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = '#F8F2DE';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = '#F8F2DE';
                        }}
                      >
                        <Activity size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => handleEditPatient(patient)}
                      style={{
                        padding: '6px',
                        background: '#F8F2DE',
                        color: '#A31D1D',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'background 0.2s',
                      }}
                      title="Edit"
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                    >
                      <Edit size={14} />
                    </button>
                    <button
                      onClick={() => handleDeletePatient(patient)}
                      style={{
                        padding: '6px',
                        background: '#F8F2DE',
                        color: '#A31D1D',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'background 0.2s',
                      }}
                      title="Delete"
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = '#F8F2DE';
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderPatientList = () => {
    if (viewMode === 'grid') {
      return renderGridView();
    } else {
      return renderListView();
    }
  };

  const renderPatientModal = () => {
    if (!selectedPatient) return null;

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
        }}
      >
        <div
          style={{
            background: 'white',
            padding: '30px',
            borderRadius: '8px',
            width: '90%',
            maxWidth: '600px',
            maxHeight: '80vh',
            overflow: 'auto',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '20px',
              borderBottom: '1px solid #e9ecef',
              paddingBottom: '15px',
            }}
          >
            <h2 style={{ margin: 0, color: '#A31D1D', fontWeight: 'bold' }}>
              {modalType === 'view' ? 'Patient Details' : 'Edit Patient'}
            </h2>
            <button
              onClick={() => setShowModal(false)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '5px',
                borderRadius: '50%',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                transition: 'background 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#f8f9fa';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'none';
              }}
            >
              <X size={24} color="#A31D1D" />
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '15px',
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                First Name
              </label>
              <input
                type="text"
                name="firstName"
                value={selectedPatient.firstName}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Middle Name
              </label>
              <input
                type="text"
                name="middleName"
                value={selectedPatient.middleName}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Last Name
              </label>
              <input
                type="text"
                name="lastName"
                value={selectedPatient.lastName}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Suffix
              </label>
              <input
                type="text"
                name="suffix"
                value={selectedPatient.suffix}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Date of Birth
              </label>
              <input
                type="date"
                name="dateOfBirth"
                value={selectedPatient.dateOfBirth}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Sex
              </label>
              <select
                name="gender"
                value={selectedPatient.gender}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Civil Status
              </label>
              <select
                name="civilStatus"
                value={selectedPatient.civilStatus}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              >
                <option value="Single">Single</option>
                <option value="Married">Married</option>
                <option value="Widowed">Widowed</option>
                <option value="Separated">Separated</option>
                <option value="Divorced">Divorced</option>
              </select>
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Nationality
              </label>
              <input
                type="text"
                name="nationality"
                value={selectedPatient.nationality}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Phone Number{' '}
                {modalType === 'edit' && (
                  <span style={{ color: '#A31D1D' }}>*</span>
                )}
              </label>
              <input
                type="tel"
                name="phone"
                value={selectedPatient.phone}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Email{' '}
                {modalType === 'edit' && (
                  <span style={{ color: '#A31D1D' }}>*</span>
                )}
              </label>
              <input
                type="email"
                name="email"
                value={selectedPatient.email}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Current City
              </label>
              <input
                type="text"
                name="city"
                value={selectedPatient.city}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                Province
              </label>
              <input
                type="text"
                name="province"
                value={selectedPatient.address?.province || ''}
                onChange={(e) => {
                  setSelectedPatient({
                    ...selectedPatient,
                    address: {
                      ...selectedPatient.address,
                      province: e.target.value,
                    },
                  });
                }}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                UIC
              </label>
              <input
                type="text"
                value={selectedPatient.uic}
                disabled={true}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: '#F8F2DE',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  marginBottom: '5px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#A31D1D',
                }}
              >
                PhilHealth No.
              </label>
              <input
                type="text"
                name="philhealthNo"
                value={selectedPatient.philhealthNo || ''}
                onChange={handleInputChange}
                disabled={modalType === 'view'}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  width: '100%',
                  fontSize: '14px',
                  background: modalType === 'view' ? '#F8F2DE' : 'white',
                }}
              />
            </div>
          </div>

          {modalType === 'view' && (
            <div style={{ marginTop: '20px' }}>
              <h3
                style={{
                  margin: '0 0 10px 0',
                  fontSize: '16px',
                  color: '#A31D1D',
                }}
              >
                Medical Information
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '15px',
                }}
              >
                <div>
                  <label
                    style={{
                      display: 'block',
                      marginBottom: '5px',
                      fontSize: '14px',
                      fontWeight: '500',
                      color: '#A31D1D',
                    }}
                  >
                    Risk Level
                  </label>
                  <div
                    style={{
                      padding: '8px 12px',
                      border: '1px solid #ced4da',
                      borderRadius: '4px',
                      background: '#F8F2DE',
                      fontSize: '14px',
                    }}
                  >
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: getRiskLevelColor(
                          selectedPatient.riskLevel
                        ),
                        color: 'white',
                        fontSize: '12px',
                        fontWeight: 'bold',
                      }}
                    >
                      {selectedPatient.riskLevel}
                    </span>
                  </div>
                </div>
                <div>
                  <label
                    style={{
                      display: 'block',
                      marginBottom: '5px',
                      fontSize: '14px',
                      fontWeight: '500',
                      color: '#A31D1D',
                    }}
                  >
                    Last Visit
                  </label>
                  <div
                    style={{
                      padding: '8px 12px',
                      border: '1px solid #ced4da',
                      borderRadius: '4px',
                      background: '#F8F2DE',
                      fontSize: '14px',
                    }}
                  >
                    {selectedPatient.lastVisit}
                  </div>
                </div>
                <div>
                  <label
                    style={{
                      display: 'block',
                      marginBottom: '5px',
                      fontSize: '14px',
                      fontWeight: '500',
                      color: '#A31D1D',
                    }}
                  >
                    Facility
                  </label>
                  <div
                    style={{
                      padding: '8px 12px',
                      border: '1px solid #ced4da',
                      borderRadius: '4px',
                      background: '#F8F2DE',
                      fontSize: '14px',
                    }}
                  >
                    {selectedPatient.facilityName || 'N/A'}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
              marginTop: '20px',
              borderTop: '1px solid #e9ecef',
              paddingTop: '15px',
            }}
          >
            {modalType === 'view' ? (
              <>
                <button
                  onClick={() => {
                    setModalType('edit');
                  }}
                  style={{
                    padding: '8px 16px',
                    background: '#F8F2DE',
                    color: '#A31D1D',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontWeight: '500',
                  }}
                >
                  <Edit size={16} />
                  Edit
                </button>
                <button
                  onClick={() => setShowModal(false)}
                  style={{
                    padding: '8px 16px',
                    background: '#A31D1D',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontWeight: '500',
                  }}
                >
                  Close
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setShowModal(false)}
                  style={{
                    padding: '8px 16px',
                    background: '#F8F2DE',
                    color: '#A31D1D',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontWeight: '500',
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSavePatient}
                  style={{
                    padding: '8px 16px',
                    background: '#D84040',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontWeight: '500',
                  }}
                >
                  Update Patient
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderAddPatientModal = () => {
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
        }}
      >
        <div
          style={{
            background: 'white',
            borderRadius: '12px',
            width: '90%',
            maxWidth: '700px',
            maxHeight: '90vh',
            overflow: 'hidden',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Header */}
          <div
            style={{
              background: 'linear-gradient(135deg, #D84040 0%, #A31D1D 100%)',
              color: 'white',
              textAlign: 'center',
              padding: '30px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ margin: 0, color: 'white', fontWeight: 'bold' }}>
                Add New Patient
              </h2>
              <button
                onClick={() => setShowAddModal(false)}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '8px',
                  borderRadius: '50%',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  transition: 'background 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.3)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.2)';
                }}
              >
                <X size={20} color="white" />
              </button>
            </div>
          </div>

          {/* Progress Steps */}
          <div
            style={{
              padding: '30px 30px 20px 30px',
              borderBottom: '1px solid #e9ecef',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                position: 'relative',
                marginBottom: '20px',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: '20px',
                  left: 0,
                  right: 0,
                  height: '2px',
                  background: '#e9ecef',
                  zIndex: 0,
                }}
              />
              <div
                style={{
                  position: 'relative',
                  textAlign: 'center',
                  flex: 1,
                  zIndex: 1,
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background:
                      addPatientStep >= 1 ? '#D84040' : '#F8F2DE',
                    border: `2px solid ${
                      addPatientStep >= 1 ? '#D84040' : '#e9ecef'
                    }`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 10px',
                    fontWeight: '600',
                    color: addPatientStep >= 1 ? 'white' : '#A31D1D',
                    transition: 'all 0.3s',
                  }}
                >
                  1
                </div>
                <div
                  style={{
                    fontSize: '13px',
                    color: addPatientStep >= 1 ? '#D84040' : '#6c757d',
                    fontWeight: addPatientStep === 1 ? '600' : 'normal',
                  }}
                >
                  Personal Info
                </div>
              </div>
              <div
                style={{
                  position: 'relative',
                  textAlign: 'center',
                  flex: 1,
                  zIndex: 1,
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background:
                      addPatientStep >= 2 ? '#D84040' : '#F8F2DE',
                    border: `2px solid ${
                      addPatientStep >= 2 ? '#D84040' : '#e9ecef'
                    }`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 10px',
                    fontWeight: '600',
                    color: addPatientStep >= 2 ? 'white' : '#A31D1D',
                    transition: 'all 0.3s',
                  }}
                >
                  2
                </div>
                <div
                  style={{
                    fontSize: '13px',
                    color: addPatientStep >= 2 ? '#D84040' : '#6c757d',
                    fontWeight: addPatientStep === 2 ? '600' : 'normal',
                  }}
                >
                  Contact & Facility
                </div>
              </div>
              <div
                style={{
                  position: 'relative',
                  textAlign: 'center',
                  flex: 1,
                  zIndex: 1,
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background:
                      addPatientStep >= 3 ? '#D84040' : '#F8F2DE',
                    border: `2px solid ${
                      addPatientStep >= 3 ? '#D84040' : '#e9ecef'
                    }`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 10px',
                    fontWeight: '600',
                    color: addPatientStep >= 3 ? 'white' : '#A31D1D',
                    transition: 'all 0.3s',
                  }}
                >
                  3
                </div>
                <div
                  style={{
                    fontSize: '13px',
                    color: addPatientStep >= 3 ? '#D84040' : '#6c757d',
                    fontWeight: addPatientStep === 3 ? '600' : 'normal',
                  }}
                >
                  Account Setup
                </div>
              </div>
              <div
                style={{
                  position: 'relative',
                  textAlign: 'center',
                  flex: 1,
                  zIndex: 1,
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background:
                      addPatientStep >= 4 ? '#28a745' : '#F8F2DE',
                    border: `2px solid ${
                      addPatientStep >= 4 ? '#28a745' : '#e9ecef'
                    }`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 10px',
                    fontWeight: '600',
                    color: addPatientStep >= 4 ? 'white' : '#A31D1D',
                    transition: 'all 0.3s',
                  }}
                >
                  4
                </div>
                <div
                  style={{
                    fontSize: '13px',
                    color: addPatientStep >= 4 ? '#28a745' : '#6c757d',
                    fontWeight: addPatientStep === 4 ? '600' : 'normal',
                  }}
                >
                  Complete
                </div>
              </div>
            </div>
          </div>

          {/* Form Body */}
          <div
            style={{
              padding: '30px',
              overflow: 'auto',
              flex: 1,
            }}
          >
            {/* Step 1: Personal Information */}
            {addPatientStep === 1 && (
              <div>
                <div
                  style={{
                    background: '#eff6ff',
                    padding: '15px',
                    borderRadius: '8px',
                    marginBottom: '20px',
                    borderLeft: '4px solid #D84040',
                  }}
                >
                  <strong>Personal Information</strong>
                  <br />
                  Please provide the patient's personal details. All information
                  is confidential and secure.
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <h3
                    style={{
                      fontSize: '18px',
                      color: '#A31D1D',
                      marginBottom: '20px',
                      paddingBottom: '10px',
                      borderBottom: '2px solid #e9ecef',
                    }}
                  >
                    Personal Information
                  </h3>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '15px',
                      marginBottom: '15px',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        First Name <span style={{ color: '#dc3545' }}>*</span>
                      </label>
                      <input
                        type="text"
                        name="firstName"
                        value={newPatient.firstName}
                        onChange={handleNewPatientInputChange}
                        placeholder="Enter first name"
                        style={{
                          padding: '10px 12px',
                          border: `1px solid ${
                            addPatientErrors.firstName ? '#dc3545' : '#ced4da'
                          }`,
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                      {addPatientErrors.firstName && (
                        <div
                          style={{
                            color: '#dc3545',
                            fontSize: '12px',
                            marginTop: '5px',
                          }}
                        >
                          {addPatientErrors.firstName}
                        </div>
                      )}
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Middle Name
                      </label>
                      <input
                        type="text"
                        name="middleName"
                        value={newPatient.middleName}
                        onChange={handleNewPatientInputChange}
                        placeholder="Enter middle name (optional)"
                        style={{
                          padding: '10px 12px',
                          border: '1px solid #ced4da',
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '15px',
                      marginBottom: '15px',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Last Name <span style={{ color: '#dc3545' }}>*</span>
                      </label>
                      <input
                        type="text"
                        name="lastName"
                        value={newPatient.lastName}
                        onChange={handleNewPatientInputChange}
                        placeholder="Enter last name"
                        style={{
                          padding: '10px 12px',
                          border: `1px solid ${
                            addPatientErrors.lastName ? '#dc3545' : '#ced4da'
                          }`,
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                      {addPatientErrors.lastName && (
                        <div
                          style={{
                            color: '#dc3545',
                            fontSize: '12px',
                            marginTop: '5px',
                          }}
                        >
                          {addPatientErrors.lastName}
                        </div>
                      )}
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Suffix
                      </label>
                      <select
                        name="suffix"
                        value={newPatient.suffix}
                        onChange={handleNewPatientInputChange}
                        style={{
                          padding: '10px 12px',
                          border: '1px solid #ced4da',
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      >
                        <option value="">None</option>
                        <option value="Jr.">Jr.</option>
                        <option value="Sr.">Sr.</option>
                        <option value="II">II</option>
                        <option value="III">III</option>
                      </select>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '15px',
                      marginBottom: '15px',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Date of Birth <span style={{ color: '#dc3545' }}>*</span>
                      </label>
                      <input
                        type="date"
                        name="dateOfBirth"
                        value={newPatient.dateOfBirth}
                        onChange={handleNewPatientInputChange}
                        max="2010-12-31"
                        style={{
                          padding: '10px 12px',
                          border: `1px solid ${
                            addPatientErrors.dateOfBirth ? '#dc3545' : '#ced4da'
                          }`,
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                      {addPatientErrors.dateOfBirth && (
                        <div
                          style={{
                            color: '#dc3545',
                            fontSize: '12px',
                            marginTop: '5px',
                          }}
                        >
                          {addPatientErrors.dateOfBirth}
                        </div>
                      )}
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Sex Assigned at Birth{' '}
                        <span style={{ color: '#dc3545' }}>*</span>
                      </label>
                      <select
                        name="gender"
                        value={newPatient.gender}
                        onChange={handleNewPatientInputChange}
                        style={{
                          padding: '10px 12px',
                          border: `1px solid ${
                            addPatientErrors.gender ? '#dc3545' : '#ced4da'
                          }`,
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      >
                        <option value="">Select</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                      {addPatientErrors.gender && (
                        <div
                          style={{
                            color: '#dc3545',
                            fontSize: '12px',
                            marginTop: '5px',
                          }}
                        >
                          {addPatientErrors.gender}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Civil Status
                    </label>
                    <select
                      name="civilStatus"
                      value={newPatient.civilStatus}
                      onChange={handleNewPatientInputChange}
                      style={{
                        padding: '10px 12px',
                        border: '1px solid #ced4da',
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                      }}
                    >
                      <option value="">Select Status</option>
                      <option value="Single">Single</option>
                      <option value="Married">Married</option>
                      <option value="Widowed">Widowed</option>
                      <option value="Separated">Separated</option>
                      <option value="Divorced">Divorced</option>
                    </select>
                  </div>

                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Nationality
                    </label>
                    <input
                      type="text"
                      name="nationality"
                      value={newPatient.nationality}
                      onChange={handleNewPatientInputChange}
                      style={{
                        padding: '10px 12px',
                        border: '1px solid #ced4da',
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                      }}
                    />
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '15px',
                      marginBottom: '15px',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Mother's Name{' '}
                        <span style={{ color: '#dc3545' }}>*</span>
                      </label>
                      <input
                        type="text"
                        name="motherName"
                        value={newPatient.motherName}
                        onChange={handleNewPatientInputChange}
                        placeholder="Enter mother's full name"
                        style={{
                          padding: '10px 12px',
                          border: `1px solid ${
                            addPatientErrors.motherName ? '#dc3545' : '#ced4da'
                          }`,
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                      {addPatientErrors.motherName && (
                        <div
                          style={{
                            color: '#dc3545',
                            fontSize: '12px',
                            marginTop: '5px',
                          }}
                        >
                          {addPatientErrors.motherName}
                        </div>
                      )}
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Father's Name{' '}
                        <span style={{ color: '#dc3545' }}>*</span>
                      </label>
                      <input
                        type="text"
                        name="fatherName"
                        value={newPatient.fatherName}
                        onChange={handleNewPatientInputChange}
                        placeholder="Enter father's full name"
                        style={{
                          padding: '10px 12px',
                          border: `1px solid ${
                            addPatientErrors.fatherName ? '#dc3545' : '#ced4da'
                          }`,
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                      {addPatientErrors.fatherName && (
                        <div
                          style={{
                            color: '#dc3545',
                            fontSize: '12px',
                            marginTop: '5px',
                          }}
                        >
                          {addPatientErrors.fatherName}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Birth Order <span style={{ color: '#dc3545' }}>*</span>
                    </label>
                    <input
                      type="number"
                      name="birthOrder"
                      value={newPatient.birthOrder}
                      onChange={handleNewPatientInputChange}
                      min="1"
                      placeholder="e.g., 1, 2, 3..."
                      style={{
                        padding: '10px 12px',
                        border: `1px solid ${
                          addPatientErrors.birthOrder ? '#dc3545' : '#ced4da'
                        }`,
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                      }}
                    />
                    <small style={{ color: '#6c757d', fontSize: '12px' }}>
                      Patient's position among siblings (1 = firstborn, 2 =
                      second, etc.)
                    </small>
                    {addPatientErrors.birthOrder && (
                      <div
                        style={{
                          color: '#dc3545',
                          fontSize: '12px',
                          marginTop: '5px',
                        }}
                      >
                        {addPatientErrors.birthOrder}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Contact Details & Facility */}
            {addPatientStep === 2 && (
              <div>
                <div
                  style={{
                    background: '#eff6ff',
                    padding: '15px',
                    borderRadius: '8px',
                    marginBottom: '20px',
                    borderLeft: '4px solid #D84040',
                  }}
                >
                  <strong>Contact Information & Facility</strong>
                  <br />
                  Please provide contact details and select the preferred
                  facility.
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <h3
                    style={{
                      fontSize: '18px',
                      color: '#A31D1D',
                      marginBottom: '20px',
                      paddingBottom: '10px',
                      borderBottom: '2px solid #e9ecef',
                    }}
                  >
                    Contact Information
                  </h3>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '15px',
                      marginBottom: '15px',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Mobile Number
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        value={newPatient.phone}
                        onChange={handleNewPatientInputChange}
                        placeholder="09XX-XXX-XXXX"
                        style={{
                          padding: '10px 12px',
                          border: '1px solid #ced4da',
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                      <small style={{ color: '#6c757d', fontSize: '12px' }}>
                        Format: 09XX-XXX-XXXX
                      </small>
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Email Address
                      </label>
                      <input
                        type="email"
                        name="email"
                        value={newPatient.email}
                        onChange={handleNewPatientInputChange}
                        placeholder="your.email@example.com"
                        style={{
                          padding: '10px 12px',
                          border: '1px solid #ced4da',
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '15px',
                      marginBottom: '15px',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Current City
                      </label>
                      <input
                        type="text"
                        name="city"
                        value={newPatient.city}
                        onChange={handleNewPatientInputChange}
                        placeholder="Enter city"
                        style={{
                          padding: '10px 12px',
                          border: '1px solid #ced4da',
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          marginBottom: '5px',
                          fontSize: '14px',
                          fontWeight: '500',
                          color: '#A31D1D',
                        }}
                      >
                        Current Province
                      </label>
                      <input
                        type="text"
                        name="province"
                        value={newPatient.province}
                        onChange={handleNewPatientInputChange}
                        placeholder="Enter province"
                        style={{
                          padding: '10px 12px',
                          border: '1px solid #ced4da',
                          borderRadius: '4px',
                          width: '100%',
                          fontSize: '14px',
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ marginBottom: '20px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      PhilHealth Number (if available)
                    </label>
                    <input
                      type="text"
                      name="philhealthNo"
                      value={newPatient.philhealthNo}
                      onChange={handleNewPatientInputChange}
                      placeholder="XX-XXXXXXXXX-X"
                      style={{
                        padding: '10px 12px',
                        border: '1px solid #ced4da',
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                      }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <h3
                    style={{
                      fontSize: '18px',
                      color: '#A31D1D',
                      marginBottom: '20px',
                      paddingBottom: '10px',
                      borderBottom: '2px solid #e9ecef',
                    }}
                  >
                    Preferred My Hub Cares Branch
                  </h3>

                  {facilities.length === 0 ? (
                    <div style={{ color: '#6c757d' }}>
                      No facilities available at the moment.
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: '16px',
                      }}
                    >
                      {facilities.map((facility) => (
                        <label
                          key={facility.facility_id}
                          onClick={() => {
                            setNewPatient({
                              ...newPatient,
                              branch: facility.facility_id,
                            });
                            setAddPatientErrors({
                              ...addPatientErrors,
                              branch: '',
                            });
                          }}
                          style={{
                            border: `2px solid ${
                              newPatient.branch === facility.facility_id
                                ? '#D84040'
                                : '#e9ecef'
                            }`,
                            borderRadius: '8px',
                            padding: '16px',
                            cursor: 'pointer',
                            transition: 'all 0.2s',
                            background:
                              newPatient.branch === facility.facility_id
                                ? '#eff6ff'
                                : 'white',
                          }}
                          onMouseEnter={(e) => {
                            if (
                              newPatient.branch !== facility.facility_id
                            ) {
                              e.currentTarget.style.borderColor = '#D84040';
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (
                              newPatient.branch !== facility.facility_id
                            ) {
                              e.currentTarget.style.borderColor = '#e9ecef';
                            }
                          }}
                        >
                          <input
                            type="radio"
                            name="branch"
                            value={facility.facility_id}
                            checked={
                              newPatient.branch === facility.facility_id
                            }
                            onChange={() => {}}
                            style={{ display: 'none' }}
                          />
                          <div>
                            <strong style={{ color: '#A31D1D' }}>
                              🏥 {facility.facility_name || 'My Hub Cares'}
                            </strong>
                            <br />
                            {(() => {
                              // Parse address similar to BranchManagement
                              let addressObj = null;
                              if (facility.address) {
                                if (typeof facility.address === 'object' && !Array.isArray(facility.address)) {
                                  addressObj = facility.address;
                                } else if (typeof facility.address === 'string') {
                                  try {
                                    addressObj = JSON.parse(facility.address);
                                  } catch (e) {
                                    // If not JSON, treat as string
                                    addressObj = null;
                                  }
                                }
                              }
                              
                              if (addressObj && (addressObj.city || addressObj.province)) {
                                return (
                                  <small style={{ color: '#6c757d' }}>
                                    {addressObj.city}{addressObj.city && addressObj.province ? ', ' : ''}
                                    {addressObj.province}
                                  </small>
                                );
                              }
                              return null;
                            })()}
                            {facility.contact_number && (
                              <>
                                <br />
                                <small style={{ color: '#6c757d' }}>
                                  📞 {facility.contact_number}
                                </small>
                              </>
                            )}
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                  {addPatientErrors.branch && (
                    <div
                      style={{
                        color: '#dc3545',
                        fontSize: '12px',
                        marginTop: '10px',
                      }}
                    >
                      {addPatientErrors.branch}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Step 3: Account Setup */}
            {addPatientStep === 3 && (
              <div>
                <div
                  style={{
                    background: '#eff6ff',
                    padding: '15px',
                    borderRadius: '8px',
                    marginBottom: '20px',
                    borderLeft: '4px solid #D84040',
                  }}
                >
                  <strong>Create Your My Hub Cares Account</strong>
                  <br />
                  Use this account to book appointments, view prescriptions,
                  and manage your health.
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <h3
                    style={{
                      fontSize: '18px',
                      color: '#A31D1D',
                      marginBottom: '20px',
                      paddingBottom: '10px',
                      borderBottom: '2px solid #e9ecef',
                    }}
                  >
                    Account Credentials
                  </h3>

                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Username <span style={{ color: '#dc3545' }}>*</span>
                    </label>
                    <input
                      type="text"
                      name="username"
                      value={newPatient.username}
                      onChange={handleNewPatientInputChange}
                      placeholder="Choose a username"
                      minLength="4"
                      style={{
                        padding: '10px 12px',
                        border: `1px solid ${
                          addPatientErrors.username ? '#dc3545' : '#ced4da'
                        }`,
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                      }}
                    />
                    <small style={{ color: '#6c757d', fontSize: '12px' }}>
                      At least 4 characters, no spaces
                    </small>
                    {addPatientErrors.username && (
                      <div
                        style={{
                          color: '#dc3545',
                          fontSize: '12px',
                          marginTop: '5px',
                        }}
                      >
                        {addPatientErrors.username}
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Password <span style={{ color: '#dc3545' }}>*</span>
                    </label>
                    <input
                      type="password"
                      name="password"
                      value={newPatient.password}
                      onChange={handleNewPatientInputChange}
                      placeholder="Create a strong password"
                      minLength="6"
                      style={{
                        padding: '10px 12px',
                        border: `1px solid ${
                          addPatientErrors.password ? '#dc3545' : '#ced4da'
                        }`,
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                      }}
                    />
                    <small style={{ color: '#6c757d', fontSize: '12px' }}>
                      At least 6 characters
                    </small>
                    {addPatientErrors.password && (
                      <div
                        style={{
                          color: '#dc3545',
                          fontSize: '12px',
                          marginTop: '5px',
                        }}
                      >
                        {addPatientErrors.password}
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: '20px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Confirm Password{' '}
                      <span style={{ color: '#dc3545' }}>*</span>
                    </label>
                    <input
                      type="password"
                      name="confirmPassword"
                      value={newPatient.confirmPassword}
                      onChange={handleNewPatientInputChange}
                      placeholder="Re-enter password"
                      style={{
                        padding: '10px 12px',
                        border: `1px solid ${
                          addPatientErrors.confirmPassword
                            ? '#dc3545'
                            : '#ced4da'
                        }`,
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                      }}
                    />
                    {addPatientErrors.confirmPassword && (
                      <div
                        style={{
                          color: '#dc3545',
                          fontSize: '12px',
                          marginTop: '5px',
                        }}
                      >
                        {addPatientErrors.confirmPassword}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <h3
                    style={{
                      fontSize: '18px',
                      color: '#A31D1D',
                      marginBottom: '20px',
                      paddingBottom: '10px',
                      borderBottom: '2px solid #e9ecef',
                    }}
                  >
                    Terms and Consent
                  </h3>

                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        name="termsConsent"
                        checked={newPatient.termsConsent}
                        onChange={handleNewPatientInputChange}
                        style={{
                          marginRight: '10px',
                          marginTop: '3px',
                          cursor: 'pointer',
                        }}
                      />
                      <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                        I agree to the{' '}
                        <a
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            alert('Terms and Conditions:\n\n[...Your terms here...]');
                          }}
                          style={{ color: '#D84040', textDecoration: 'underline' }}
                        >
                          Terms and Conditions
                        </a>{' '}
                        and{' '}
                        <a
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            alert('Privacy Policy:\n\n[...Your privacy here...]');
                          }}
                          style={{ color: '#D84040', textDecoration: 'underline' }}
                        >
                          Privacy Policy
                        </a>
                      </span>
                    </label>
                    {addPatientErrors.termsConsent && (
                      <div
                        style={{
                          color: '#dc3545',
                          fontSize: '12px',
                          marginTop: '5px',
                        }}
                      >
                        {addPatientErrors.termsConsent}
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        name="dataConsent"
                        checked={newPatient.dataConsent}
                        onChange={handleNewPatientInputChange}
                        style={{
                          marginRight: '10px',
                          marginTop: '3px',
                          cursor: 'pointer',
                        }}
                      />
                      <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                        I consent to the collection and processing of my health
                        information in accordance with the Data Privacy Act of
                        2012
                      </span>
                    </label>
                    {addPatientErrors.dataConsent && (
                      <div
                        style={{
                          color: '#dc3545',
                          fontSize: '12px',
                          marginTop: '5px',
                        }}
                      >
                        {addPatientErrors.dataConsent}
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        name="smsConsent"
                        checked={newPatient.smsConsent}
                        onChange={handleNewPatientInputChange}
                        style={{
                          marginRight: '10px',
                          marginTop: '3px',
                          cursor: 'pointer',
                        }}
                      />
                      <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                        I agree to receive appointment reminders and health
                        updates via SMS and email
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* Step 4: Confirmation */}
            {addPatientStep === 4 && (
              <div>
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '64px',
                    margin: '20px 0',
                  }}
                >
                  ✅
                </div>
                <h2
                  style={{
                    textAlign: 'center',
                    color: '#A31D1D',
                    marginBottom: '20px',
                  }}
                >
                  Registration Successful!
                </h2>

                <div
                  style={{
                    background: '#eff6ff',
                    padding: '20px',
                    borderRadius: '8px',
                    marginBottom: '20px',
                    borderLeft: '4px solid #D84040',
                  }}
                >
                  <strong>Welcome to the My Hub Cares family!</strong>
                  <br />
                  The patient account has been created successfully. They can now
                  access their patient portal.
                  <br />
                  <em style={{ color: '#D84040' }}>
                    "It's my hub, and it's yours" - Welcome Home! 🏠
                  </em>
                </div>

                <div
                  style={{
                    background: 'white',
                    border: '1px solid #e9ecef',
                    borderRadius: '8px',
                    padding: '20px',
                    marginBottom: '20px',
                  }}
                >
                  <h4 style={{ color: '#A31D1D', marginBottom: '15px' }}>
                    Account Details
                  </h4>
                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Unique Identifier Code (UIC)
                    </label>
                    <input
                      type="text"
                      value={addPatientConfirmation.uic}
                      readOnly
                      style={{
                        padding: '10px 12px',
                        border: '1px solid #ced4da',
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                        background: '#F8F2DE',
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: '15px' }}>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Username
                    </label>
                    <input
                      type="text"
                      value={addPatientConfirmation.username}
                      readOnly
                      style={{
                        padding: '10px 12px',
                        border: '1px solid #ced4da',
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                        background: '#F8F2DE',
                      }}
                    />
                  </div>
                  <div>
                    <label
                      style={{
                        display: 'block',
                        marginBottom: '5px',
                        fontSize: '14px',
                        fontWeight: '500',
                        color: '#A31D1D',
                      }}
                    >
                      Preferred Branch
                    </label>
                    <input
                      type="text"
                      value={addPatientConfirmation.branch}
                      readOnly
                      style={{
                        padding: '10px 12px',
                        border: '1px solid #ced4da',
                        borderRadius: '4px',
                        width: '100%',
                        fontSize: '14px',
                        background: '#F8F2DE',
                      }}
                    />
                  </div>
                </div>

                <div
                  style={{
                    background: '#d1ecf1',
                    border: '1px solid #bee5eb',
                    borderRadius: '8px',
                    padding: '15px',
                    marginBottom: '20px',
                  }}
                >
                  <strong style={{ color: '#0c5460' }}>Next Steps:</strong>
                  <ul
                    style={{
                      margin: '10px 0 0 20px',
                      color: '#0c5460',
                      fontSize: '14px',
                    }}
                  >
                    <li>Log in to the patient portal</li>
                    <li>Complete the health profile</li>
                    <li>Book the first appointment</li>
                    <li>Set up medication reminders</li>
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* Form Actions */}
          {addPatientStep < 4 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '20px 30px',
                borderTop: '1px solid #e9ecef',
                background: '#f8f9fa',
              }}
            >
              <button
                type="button"
                onClick={previousAddPatientStep}
                style={{
                  padding: '10px 20px',
                  background: '#F8F2DE',
                  color: '#A31D1D',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontWeight: '500',
                  display: addPatientStep > 1 ? 'block' : 'none',
                }}
              >
                ← Previous
              </button>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  style={{
                    padding: '10px 20px',
                    background: '#F8F2DE',
                    color: '#A31D1D',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontWeight: '500',
                  }}
                >
                  Cancel
                </button>
                {addPatientStep < 3 ? (
                  <button
                    type="button"
                    onClick={nextAddPatientStep}
                    style={{
                      padding: '10px 20px',
                      background: '#D84040',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      fontWeight: '500',
                    }}
                  >
                    Next →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSaveNewPatient}
                    style={{
                      padding: '10px 20px',
                      background: '#28a745',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      fontWeight: '500',
                    }}
                  >
                    Complete Registration
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Step 4 Actions */}
          {addPatientStep === 4 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                padding: '20px 30px',
                borderTop: '1px solid #e9ecef',
                background: '#f8f9fa',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  fetchPatients();
                }}
                style={{
                  padding: '10px 20px',
                  background: '#D84040',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontWeight: '500',
                  fontSize: '16px',
                }}
              >
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderArpaModal = () => {
    if (!selectedPatient) return null;

    const { arpaData } = selectedPatient;

    // Derive primary ARPA score from backend data if available, otherwise fall back to mock data
    const primaryScore = arpaScores.length > 0 ? arpaScores[0] : null;
    const primaryScoreValue =
      primaryScore?.score ?? primaryScore?.arpa_risk_score ?? null;

    // Risk level mapping aligned with Profile.jsx / ARPA docs
    const derivedRiskLevel =
      primaryScore?.risk_level ||
      (primaryScoreValue != null
        ? primaryScoreValue >= 75
          ? 'CRITICAL'
          : primaryScoreValue >= 50
          ? 'HIGH'
          : primaryScoreValue >= 25
          ? 'MEDIUM'
          : 'LOW'
        : arpaData?.riskLevel || 'LOW');

    const displayRiskLevel = derivedRiskLevel;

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
        }}
      >
        <div
          style={{
            background: 'white',
            padding: '30px',
            borderRadius: '8px',
            width: '90%',
            maxWidth: '700px',
            maxHeight: '80vh',
            overflow: 'auto',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '20px',
              borderBottom: '1px solid #e9ecef',
              paddingBottom: '15px',
            }}
          >
            <h2 style={{ margin: 0, color: '#A31D1D', fontWeight: 'bold' }}>
              ARPA Risk Assessment - {selectedPatient.firstName}{' '}
              {selectedPatient.lastName}
            </h2>
            <button
              onClick={() => setShowArpaModal(false)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '5px',
                borderRadius: '50%',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                transition: 'background 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#f8f9fa';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'none';
              }}
            >
              <X size={24} color="#A31D1D" />
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginBottom: '30px',
              background: '#f8f9fa',
              padding: '20px',
              borderRadius: '8px',
            }}
          >
            <div>
              <h3
                style={{
                  margin: '0 0 10px 0',
                  fontSize: '18px',
                  color: getRiskLevelColor(displayRiskLevel),
                }}
              >
                Risk Level: {displayRiskLevel}
              </h3>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span
                  style={{
                    fontSize: '24px',
                    fontWeight: 'bold',
                    color: '#A31D1D',
                  }}
                >
                  {primaryScoreValue != null
                    ? primaryScoreValue
                    : arpaData.compliancePercentage}
                </span>
                <span style={{ marginLeft: '10px', color: '#A31D1D' }}>
                  {primaryScoreValue != null ? 'Risk Score' : 'Compliance Rate'}
                </span>
              </div>
            </div>
            <div
              style={{
                width: '100px',
                height: '100px',
                borderRadius: '50%',
                background: `conic-gradient(
                  ${getRiskLevelColor(displayRiskLevel)} 0% ${
                  primaryScoreValue != null
                    ? primaryScoreValue
                    : arpaData.compliancePercentage
                }%,
                  #e9ecef ${
                    primaryScoreValue != null
                      ? primaryScoreValue
                      : arpaData.compliancePercentage
                  }% 100%
                )`,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <div
                style={{
                  width: '80px',
                  height: '80px',
                  borderRadius: '50%',
                  background: 'white',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  fontSize: '18px',
                  fontWeight: 'bold',
                }}
              >
                {primaryScoreValue != null
                  ? primaryScoreValue
                  : arpaData.compliancePercentage}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: '30px' }}>
            <h3 style={{ margin: '0 0 15px 0', color: '#A31D1D', fontWeight: 'bold' }}>
              Risk Components
            </h3>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '15px',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '5px',
                  }}
                >
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    Missed Medications
                  </span>
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    {arpaData.riskComponents.missedMedications}/100
                  </span>
                </div>
                <div
                  style={{
                    height: '10px',
                    background: '#e9ecef',
                    borderRadius: '5px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${arpaData.riskComponents.missedMedications}%`,
                      background: getRiskLevelColor(arpaData.riskLevel),
                    }}
                  />
                </div>
              </div>
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '5px',
                  }}
                >
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    Missed Appointments
                  </span>
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    {arpaData.riskComponents.missedAppointments}/100
                  </span>
                </div>
                <div
                  style={{
                    height: '10px',
                    background: '#e9ecef',
                    borderRadius: '5px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${arpaData.riskComponents.missedAppointments}%`,
                      background: getRiskLevelColor(arpaData.riskLevel),
                    }}
                  />
                </div>
              </div>
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '5px',
                  }}
                >
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    Lab Compliance
                  </span>
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    {arpaData.riskComponents.labCompliance}/100
                  </span>
                </div>
                <div
                  style={{
                    height: '10px',
                    background: '#e9ecef',
                    borderRadius: '5px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${arpaData.riskComponents.labCompliance}%`,
                      background: getRiskLevelColor(arpaData.riskLevel),
                    }}
                  />
                </div>
              </div>
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '5px',
                  }}
                >
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    Time Since Last Visit
                  </span>
                  <span style={{ fontSize: '14px', color: '#A31D1D' }}>
                    {arpaData.riskComponents.timeSinceLastVisit}/100
                  </span>
                </div>
                <div
                  style={{
                    height: '10px',
                    background: '#e9ecef',
                    borderRadius: '5px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${arpaData.riskComponents.timeSinceLastVisit}%`,
                      background: getRiskLevelColor(arpaData.riskLevel),
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginBottom: '30px' }}>
            <h3 style={{ margin: '0 0 15px 0', color: '#A31D1D', fontWeight: 'bold' }}>
              Recommendations
            </h3>
            <div
              style={{
                padding: '15px',
                background: '#F8F2DE',
                borderRadius: '4px',
                fontSize: '14px',
                color: '#A31D1D',
              }}
            >
              {arpaData.recommendations}
            </div>
          </div>

          <div style={{ marginBottom: '30px' }}>
            <h3 style={{ margin: '0 0 15px 0', color: '#A31D1D', fontWeight: 'bold' }}>
              Risk Trend (Last 6 Months)
            </h3>
            <div
              style={{
                height: '200px',
                position: 'relative',
                  background: '#F8F2DE',
                  borderRadius: '8px',
                  padding: '10px',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '10px',
                  height: 'calc(100% - 20px)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  fontSize: '12px',
                  color: '#6c757d',
                }}
              >
                <span>100</span>
                <span>75</span>
                <span>50</span>
                <span>25</span>
                <span>0</span>
              </div>

              <div
                style={{
                  height: '100%',
                  borderLeft: '1px solid #e9ecef',
                  borderBottom: '1px solid #e9ecef',
                  position: 'relative',
                  paddingLeft: '30px',
                  marginLeft: '20px',
                }}
              >
                {arpaData.riskTrend.map((item, index) => (
                  <div
                    key={index}
                    style={{
                      position: 'absolute',
                      bottom: '0',
                      left: `${index * 16.66}%`,
                      width: '10%',
                      height: `${item.value}%`,
                      background: getRiskLevelColor(arpaData.riskLevel),
                      borderRadius: '4px 4px 0 0',
                    }}
                  />
                ))}

                <div
                  style={{
                    position: 'absolute',
                    bottom: '-25px',
                    left: '0',
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '12px',
                    color: '#A31D1D',
                  }}
                >
                  {arpaData.riskTrend.map((item, index) => (
                    <span
                      key={index}
                      style={{ width: '16.66%', textAlign: 'center' }}
                    >
                      {item.month}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ARPA Risk Score History (from backend) */}
          {arpaLoading ? (
            <div style={{ marginBottom: '20px' }}>
              <h3
                style={{
                  margin: '0 0 10px 0',
                  color: '#A31D1D',
                  fontWeight: 'bold',
                }}
              >
                Risk Score History
              </h3>
              <p style={{ color: '#6c757d', fontSize: '14px' }}>Loading ARPA history...</p>
            </div>
          ) : (
            arpaScores.length > 0 && (
              <div style={{ marginBottom: '30px' }}>
                <h3
                  style={{
                    margin: '0 0 15px 0',
                    color: '#A31D1D',
                    fontWeight: 'bold',
                  }}
                >
                  Risk Score History
                </h3>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    maxHeight: '240px',
                    overflowY: 'auto',
                  }}
                >
                  {arpaScores.map((score, index) => {
                    const scoreValue =
                      score.score ?? score.arpa_risk_score ?? null;
                    const riskLevel =
                      score.risk_level ||
                      (scoreValue != null
                        ? scoreValue >= 75
                          ? 'CRITICAL'
                          : scoreValue >= 50
                          ? 'HIGH'
                          : scoreValue >= 25
                          ? 'MEDIUM'
                          : 'LOW'
                        : 'LOW');

                    const color =
                      riskLevel === 'CRITICAL'
                        ? '#dc3545'
                        : riskLevel === 'HIGH'
                        ? '#fd7e14'
                        : riskLevel === 'MEDIUM'
                        ? '#ffc107'
                        : '#28a745';

                    const isMostRecent = index === 0;

                    return (
                      <div
                        key={score.risk_score_id || `score-${index}`}
                        style={{
                          padding: '12px',
                          borderRadius: '6px',
                          border: isMostRecent
                            ? '2px solid #D84040'
                            : '1px solid #e9ecef',
                          background: isMostRecent ? '#fff5f5' : '#ffffff',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontSize: '16px',
                              fontWeight: 'bold',
                              color,
                            }}
                          >
                            {scoreValue != null ? scoreValue : 'N/A'}
                          </div>
                          <div
                            style={{
                              fontSize: '12px',
                              color: '#6c757d',
                              marginTop: '2px',
                            }}
                          >
                            {score.calculated_on || score.arpa_last_calculated
                              ? new Date(
                                  score.calculated_on ||
                                    score.arpa_last_calculated
                                ).toLocaleDateString()
                              : 'Date unknown'}
                          </div>
                        </div>
                        <div
                          style={{
                            padding: '4px 10px',
                            borderRadius: '14px',
                            background: color,
                            color: 'white',
                            fontSize: '11px',
                            fontWeight: 'bold',
                          }}
                        >
                          {riskLevel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
              marginTop: '20px',
              borderTop: '1px solid #e9ecef',
              paddingTop: '15px',
            }}
          >
            <button
              onClick={() => setShowArpaModal(false)}
              style={{
                padding: '8px 16px',
                    background: '#ECDCBF',
                    color: '#A31D1D',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontWeight: '500',
              }}
            >
              Close
            </button>
            <button
              style={{
                padding: '8px 16px',
                background: '#28a745',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontWeight: '500',
              }}
            >
              <TrendingUp size={16} />
              Update Assessment
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      style={{
        padding: '20px',
        backgroundColor: 'white',
        minHeight: '100vh',
        paddingTop: '100px',
      }}
    >
      {/* Header with Title */}
      <div style={{ 
        marginBottom: '30px', 
        background: 'linear-gradient(to right, #D84040, #A31D1D)', 
        padding: '30px', 
        borderRadius: '12px', 
        boxShadow: '0 4px 15px rgba(216, 64, 64, 0.2)' 
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: '0 0 5px 0', color: 'white', fontSize: '24px', fontWeight: 'bold' }}>Patient Management</h2>
            <p style={{ margin: 0, color: '#F8F2DE', fontSize: '16px' }}>Manage patient records and information</p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={handleAddPatient}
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
                gap: '5px'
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
              <Plus size={16} />
              Add New Patient
            </button>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '15px', marginBottom: '30px' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={18}
            color="#A31D1D"
            style={{
              position: 'absolute',
              left: '15px',
              top: '50%',
              transform: 'translateY(-50%)',
            }}
          />
          <input
            type="text"
            placeholder="Search patients..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              padding: '10px 15px 10px 45px',
              border: '1px solid #ced4da',
              borderRadius: '4px',
              width: '100%',
              background: 'white',
              fontSize: '14px',
            }}
          />
        </div>
        <div style={{ position: 'relative' }}>
          <Filter
            size={18}
            color="#A31D1D"
            style={{
              position: 'absolute',
              left: '15px',
              top: '50%',
              transform: 'translateY(-50%)',
            }}
          />
          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value)}
            style={{
              padding: '10px 15px 10px 45px',
              border: '1px solid #ced4da',
              borderRadius: '4px',
              appearance: 'none',
              background: 'white',
              paddingRight: '30px',
              fontSize: '14px',
            }}
          >
            <option value="all">All Genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Other">Other</option>
          </select>
        </div>
        <div
          style={{
            display: 'flex',
            background: '#ECDCBF',
            borderRadius: '4px',
            padding: '2px',
          }}
        >
          <button
            onClick={() => setViewMode('grid')}
            style={{
              padding: '8px 12px',
              background: viewMode === 'grid' ? '#D84040' : 'transparent',
              color: viewMode === 'grid' ? 'white' : '#A31D1D',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '14px',
              fontWeight: '500',
              transition: 'all 0.2s',
            }}
          >
            <Grid size={16} />
            Grid
          </button>
          <button
            onClick={() => setViewMode('list')}
            style={{
              padding: '8px 12px',
              background: viewMode === 'list' ? '#D84040' : 'transparent',
              color: viewMode === 'list' ? 'white' : '#A31D1D',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '14px',
              fontWeight: '500',
              transition: 'all 0.2s',
            }}
          >
            <List size={16} />
            List
          </button>
        </div>
      </div>

      {renderPatientList()}

      {showModal && renderPatientModal()}

      {showAddModal && renderAddPatientModal()}

      {showArpaModal && renderArpaModal()}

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
                ? '#A31D1D'
                : '#D84040',
            color: 'white',
            padding: '16px 20px',
            borderRadius: '4px',
            boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            minWidth: '300px',
            animation: 'slideIn 0.3s ease',
            zIndex: 9999,
          }}
        >
          <AlertCircle size={20} />
          <span style={{ fontSize: '14px' }}>{toast.message}</span>
        </div>
      )}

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
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};

export default Patients;

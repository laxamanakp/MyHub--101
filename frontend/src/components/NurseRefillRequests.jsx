// NurseRefillRequests.jsx
import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import {
  X,
  Search,
  AlertCircle,
  CheckCircle,
  Calendar,
  User,
  Clock,
  MapPin,
  Package,
  ChevronDown,
  ChevronUp,
  Pill,
} from 'lucide-react';
import { SOCKET_URL } from '../config/api';

const API_BASE_URL = 'http://localhost:5000/api';

const NurseRefillRequests = ({ socket }) => {
  const [refillRequests, setRefillRequests] = useState([]);
  const [filteredRequests, setFilteredRequests] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('approved'); // Show approved requests by default
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [showPickedUpModal, setShowPickedUpModal] = useState(false);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedRequests, setExpandedRequests] = useState({});
  const [approvedCount, setApprovedCount] = useState(0);

  useEffect(() => {
    fetchRefillRequests();
    
    // Set up socket listeners for real-time updates
    if (socket) {
      socket.on('refillRequestUpdated', (data) => {
        console.log('📋 Refill request updated (real-time):', data);
        fetchRefillRequests();
      });
    }

    return () => {
      if (socket) {
        socket.off('refillRequestUpdated');
      }
    };
  }, [statusFilter, socket]);

  useEffect(() => {
    // Filter requests based on search term
    const filtered = refillRequests.filter(request => {
      const patientName = `${request.first_name || ''} ${request.last_name || ''}`.toLowerCase();
      const medicationName = (request.medication_name || '').toLowerCase();
      const facilityName = (request.facility_name || '').toLowerCase();
      
      const matchesSearch = 
        patientName.includes(searchTerm.toLowerCase()) ||
        medicationName.includes(searchTerm.toLowerCase()) ||
        facilityName.includes(searchTerm.toLowerCase());
      
      return matchesSearch;
    });
    
    setFilteredRequests(filtered);
  }, [refillRequests, searchTerm]);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const fetchRefillRequests = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      
      // Fetch approved and ready requests separately (API only supports single status)
      const [approvedResponse, readyResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/refill-requests?status=approved`, {
          headers: {
            ...(token && { Authorization: `Bearer ${token}` }),
          },
        }),
        fetch(`${API_BASE_URL}/refill-requests?status=ready`, {
          headers: {
            ...(token && { Authorization: `Bearer ${token}` }),
          },
        })
      ]);
      
      const approvedData = await approvedResponse.json();
      const readyData = await readyResponse.json();

      if (approvedData.success && readyData.success) {
        // Combine approved and ready requests
        const allRequests = [
          ...(approvedData.data || []),
          ...(readyData.data || [])
        ];
        
        // Remove duplicates based on refill_id
        const uniqueRequests = allRequests.filter((request, index, self) =>
          index === self.findIndex(r => r.refill_id === request.refill_id)
        );
        
        setRefillRequests(uniqueRequests);
        
        // Count approved requests
        const approved = uniqueRequests.filter(r => r.status === 'approved');
        setApprovedCount(approved.length);
      } else {
        throw new Error(approvedData.message || readyData.message);
      }
    } catch (error) {
      console.error('Error fetching refill requests:', error);
      setToast({
        message: 'Failed to fetch refill requests: ' + error.message,
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsPickedUp = async () => {
    try {
      if (!selectedRequest) return;

      const token = localStorage.getItem('token');
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      
      if (!user.user_id) {
        setToast({
          message: 'User information not found. Please log in again.',
          type: 'error',
        });
        return;
      }

      const response = await fetch(`${API_BASE_URL}/refill-requests/${selectedRequest.refill_id}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify({
          status: 'dispensed',
          user_id: user.user_id,
        }),
      });

      const data = await response.json();

      if (data.success) {
        setToast({
          message: 'Refill request marked as Picked Up successfully. Medication has been added to patient inventory.',
          type: 'success',
        });
        setShowPickedUpModal(false);
        setSelectedRequest(null);
        fetchRefillRequests();
        
        // Emit socket event to notify case manager
        if (socket) {
          socket.emit('refillPickedUp', {
            refill_id: selectedRequest.refill_id,
            patient_id: selectedRequest.patient_id,
            medication_name: selectedRequest.medication_name,
            quantity: selectedRequest.approved_quantity || selectedRequest.quantity,
          });
        }
      } else {
        throw new Error(data.message);
      }
    } catch (error) {
      console.error('Error marking refill as picked up:', error);
      setToast({
        message: 'Failed to mark as picked up: ' + error.message,
        type: 'error',
      });
    }
  };

  const openPickedUpModal = (request) => {
    setSelectedRequest(request);
    setShowPickedUpModal(true);
  };

  const toggleRequestExpansion = (requestId) => {
    setExpandedRequests(prev => ({
      ...prev,
      [requestId]: !prev[requestId]
    }));
  };

  const getStatusBadge = (status) => {
    const statusConfig = {
      pending: { color: '#ffc107', icon: '⏳', text: 'Pending' },
      approved: { color: '#17a2b8', icon: '✓', text: 'Approved' },
      ready: { color: '#28a745', icon: '📦', text: 'Ready for Pickup' },
      dispensed: { color: '#6f42c1', icon: '💊', text: 'Picked Up' },
      declined: { color: '#dc3545', icon: '❌', text: 'Declined' },
      cancelled: { color: '#6c757d', icon: '🚫', text: 'Cancelled' }
    };
    
    const config = statusConfig[status] || statusConfig.pending;
    
    return (
      <span 
        style={{
          backgroundColor: config.color,
          color: 'white',
          padding: '4px 8px',
          borderRadius: '4px',
          fontSize: '12px',
          fontWeight: '600',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px'
        }}
      >
        {config.icon} {config.text}
      </span>
    );
  };

  if (loading) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', paddingTop: '100px' }}>
        <p>Loading refill requests...</p>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', paddingTop: '100px', backgroundColor: 'white', minHeight: '100vh' }}>
      {/* Header */}
      <div
        style={{
          background: 'linear-gradient(to right, #D84040, #A31D1D)',
          padding: '30px',
          borderRadius: '12px',
          marginBottom: '30px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <h2 style={{ margin: 0, color: 'white', fontSize: '24px', fontWeight: 'bold' }}>
            💊 Medication Refill Pickups
          </h2>
          <p style={{ margin: '5px 0 0 0', color: '#F8F2DE', fontSize: '14px' }}>
            Mark approved refill requests as picked up by patients
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span 
            style={{
              backgroundColor: '#17a2b8',
              color: 'white',
              padding: '8px 16px',
              borderRadius: '8px',
              fontSize: '16px',
              fontWeight: '600',
            }}
          >
            {approvedCount} Ready for Pickup
          </span>
        </div>
      </div>

      {/* Search and Filter */}
      <div style={{ marginBottom: '20px', position: 'relative' }}>
        <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '300px', position: 'relative' }}>
            <Search
              size={20}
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
              placeholder="Search by patient name, medication, or facility..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '12px 12px 12px 40px',
                border: '1px solid #ced4da',
                borderRadius: '8px',
                fontSize: '14px',
              }}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '12px 16px',
              border: '1px solid #ced4da',
              borderRadius: '8px',
              fontSize: '14px',
              cursor: 'pointer',
              minWidth: '200px',
            }}
          >
            <option value="approved">Approved</option>
            <option value="ready">Ready for Pickup</option>
            <option value="all">All (Approved & Ready)</option>
          </select>
        </div>
      </div>

      {/* Refill Requests List */}
      <div
        style={{
          background: 'white',
          borderRadius: '8px',
          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
          overflow: 'hidden',
        }}
      >
        {filteredRequests.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#6c757d' }}>
            <Package size={48} style={{ marginBottom: '15px', opacity: 0.5 }} />
            <p>No refill requests ready for pickup</p>
          </div>
        ) : (
          filteredRequests
            .filter(request => {
              if (statusFilter === 'all') return request.status === 'approved' || request.status === 'ready';
              return request.status === statusFilter;
            })
            .map((request) => (
            <div
              key={request.refill_id}
              style={{
                padding: '20px',
                borderBottom: '1px solid #e9ecef',
                display: 'flex',
                flexDirection: 'column',
                gap: '15px',
                background: 'white',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '18px', color: '#A31D1D' }}>
                      {request.first_name} {request.last_name}
                    </h3>
                    {getStatusBadge(request.status)}
                  </div>
                  
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px', marginBottom: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057' }}>
                      <Pill size={16} />
                      <span>{request.medication_name} {request.strength && `(${request.strength})`}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057' }}>
                      <Package size={16} />
                      <span>{request.approved_quantity || request.quantity} {request.unit || request.form || 'units'}</span>
                    </div>
                  </div>
                  
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px', marginBottom: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057' }}>
                      <Calendar size={16} />
                      <span>Pickup Date: {new Date(request.ready_for_pickup_date || request.pickup_date || request.preferred_pickup_date).toLocaleDateString()}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057' }}>
                      <MapPin size={16} />
                      <span>{request.facility_name}</span>
                    </div>
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#6c757d', fontSize: '14px' }}>
                    <Clock size={16} />
                    <span>Approved: {new Date(request.processed_at || request.submitted_at).toLocaleString()}</span>
                  </div>
                  
                  {request.patient_notes && (
                    <div style={{ marginTop: '10px', fontStyle: 'italic', color: '#6c757d' }}>
                      <strong>Patient Notes:</strong> "{request.patient_notes}"
                    </div>
                  )}
                </div>
                
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    style={{
                      padding: '8px 12px',
                      background: '#ECDCBF',
                      color: '#A31D1D',
                      border: '1px solid #ECDCBF',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      fontSize: '14px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontWeight: 500,
                    }}
                    onClick={() => toggleRequestExpansion(request.refill_id)}
                    onMouseEnter={(e) => (e.target.style.background = '#F8F2DE')}
                    onMouseLeave={(e) => (e.target.style.background = '#ECDCBF')}
                  >
                    {expandedRequests[request.refill_id] ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    Details
                  </button>
                  
                  {(request.status === 'approved' || request.status === 'ready') && (
                    <button
                      style={{
                        padding: '8px 16px',
                        background: '#28a745',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '14px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontWeight: 600,
                      }}
                      onClick={() => openPickedUpModal(request)}
                      onMouseEnter={(e) => (e.target.style.background = '#218838')}
                      onMouseLeave={(e) => (e.target.style.background = '#28a745')}
                    >
                      <CheckCircle size={16} />
                      Mark as Picked Up
                    </button>
                  )}
                </div>
              </div>
              
              {expandedRequests[request.refill_id] && (
                <div style={{ 
                  padding: '15px', 
                  backgroundColor: '#F8F2DE', 
                  borderRadius: '8px',
                  marginTop: '10px',
                  border: '1px solid #ECDCBF'
                }}>
                  <h4 style={{ margin: '0 0 10px 0', fontSize: '16px', color: '#A31D1D', fontWeight: '600' }}>
                    📊 Request Details:
                  </h4>
                  
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px', marginBottom: '10px' }}>
                    {request.remaining_pill_count !== null && request.remaining_pill_count !== undefined && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057' }}>
                        <span>🔢 Remaining Pills:</span>
                        <strong>{request.remaining_pill_count}</strong>
                      </div>
                    )}
                    {request.pills_per_day && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057' }}>
                        <span>📊 Pills Per Day:</span>
                        <strong>{request.pills_per_day}</strong>
                      </div>
                    )}
                    {request.is_eligible_for_refill !== null && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057' }}>
                        <span>✅ Eligible:</span>
                        <strong style={{ color: request.is_eligible_for_refill ? '#28a745' : '#dc3545' }}>
                          {request.is_eligible_for_refill ? 'Yes' : 'No'}
                        </strong>
                      </div>
                    )}
                  </div>
                  
                  {request.review_notes && (
                    <div style={{ 
                      padding: '10px', 
                      backgroundColor: '#e7f3ff', 
                      borderRadius: '4px',
                      marginBottom: '10px',
                      border: '1px solid #17a2b8'
                    }}>
                      <strong style={{ color: '#A31D1D' }}>Review Notes:</strong> {request.review_notes}
                    </div>
                  )}
                  
                  {request.ready_for_pickup_date && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#495057', marginBottom: '10px' }}>
                      <Calendar size={16} />
                      <span><strong>Ready for Pickup:</strong> {new Date(request.ready_for_pickup_date).toLocaleDateString()}</span>
                    </div>
                  )}
                  
                  {request.approved_quantity && request.approved_quantity !== request.quantity && (
                    <div style={{ 
                      padding: '10px', 
                      backgroundColor: '#d1ecf1', 
                      borderRadius: '4px',
                      marginBottom: '10px',
                      border: '1px solid #17a2b8'
                    }}>
                      <strong style={{ color: '#A31D1D' }}>Approved Quantity:</strong> {request.approved_quantity} {request.unit || 'units'} 
                      (Requested: {request.quantity} {request.unit || 'units'})
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Mark as Picked Up Modal */}
      {showPickedUpModal && selectedRequest && (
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
              borderRadius: '12px',
              width: '90%',
              maxWidth: '500px',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '20px', color: '#A31D1D', fontWeight: 'bold' }}>Mark as Picked Up</h3>
              <button
                onClick={() => {
                  setShowPickedUpModal(false);
                  setSelectedRequest(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                <X size={24} color="#A31D1D" />
              </button>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <p style={{ margin: '0 0 15px 0', color: '#495057' }}>
                Confirm that the patient has picked up this medication refill?
              </p>
              
              <div style={{ 
                padding: '15px', 
                backgroundColor: '#F8F2DE', 
                borderRadius: '8px',
                marginBottom: '15px',
                border: '1px solid #ECDCBF'
              }}>
                <div style={{ marginBottom: '10px' }}>
                  <strong style={{ color: '#A31D1D' }}>Patient:</strong> {selectedRequest.first_name} {selectedRequest.last_name}
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <strong style={{ color: '#A31D1D' }}>Medication:</strong> {selectedRequest.medication_name} {selectedRequest.strength && `(${selectedRequest.strength})`}
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <strong style={{ color: '#A31D1D' }}>Quantity:</strong> {selectedRequest.approved_quantity || selectedRequest.quantity} {selectedRequest.unit || selectedRequest.form || 'units'}
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <strong style={{ color: '#A31D1D' }}>Facility:</strong> {selectedRequest.facility_name}
                </div>
                <div>
                  <strong style={{ color: '#A31D1D' }}>Pickup Date:</strong> {new Date(selectedRequest.ready_for_pickup_date || selectedRequest.pickup_date || selectedRequest.preferred_pickup_date).toLocaleDateString()}
                </div>
              </div>
              
              <div style={{ 
                padding: '12px', 
                backgroundColor: '#e7f3ff', 
                borderRadius: '8px',
                border: '1px solid #17a2b8',
                marginBottom: '15px'
              }}>
                <p style={{ margin: 0, fontSize: '14px', color: '#495057' }}>
                  <strong>⚠️ Important:</strong> This action will:
                </p>
                <ul style={{ margin: '8px 0 0 0', paddingLeft: '20px', fontSize: '14px', color: '#495057' }}>
                  <li>Mark the refill request as "Picked Up" (Dispensed)</li>
                  <li>Add the medication quantity to the patient's inventory</li>
                  <li>Update facility inventory (reduce stock)</li>
                  <li>Notify the Case Manager</li>
                  <li>Notify the Patient</li>
                </ul>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => {
                  setShowPickedUpModal(false);
                  setSelectedRequest(null);
                }}
                style={{
                  padding: '10px 20px',
                  background: '#ECDCBF',
                  color: '#A31D1D',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: 500,
                }}
                onMouseEnter={(e) => (e.target.style.background = '#F8F2DE')}
                onMouseLeave={(e) => (e.target.style.background = '#ECDCBF')}
              >
                Cancel
              </button>
              <button
                onClick={handleMarkAsPickedUp}
                style={{
                  padding: '10px 20px',
                  background: '#28a745',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: 600,
                }}
                onMouseEnter={(e) => (e.target.style.background = '#218838')}
                onMouseLeave={(e) => (e.target.style.background = '#28a745')}
              >
                Confirm Picked Up
              </button>
            </div>
          </div>
        </div>
      )}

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
                ? '#A31D1D'
                : '#17a2b8',
            color: 'white',
            padding: '16px 20px',
            borderRadius: '8px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            zIndex: 10000,
            maxWidth: '400px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <AlertCircle size={20} />
          <span style={{ fontSize: '14px' }}>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default NurseRefillRequests;


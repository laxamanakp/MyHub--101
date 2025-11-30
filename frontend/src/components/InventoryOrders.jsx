import React, { useState, useEffect } from 'react';
import { Plus, Eye, CheckCircle, X, Package, Search, Filter, Edit, Truck, CheckCircle2, XCircle, Clock, Trash2 } from 'lucide-react';

const API_BASE_URL = 'http://localhost:5000/api';

const InventoryOrders = ({ socket }) => {
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [medications, setMedications] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [statusChange, setStatusChange] = useState({ status: '', notes: '' });
  const [toast, setToast] = useState(null);
  const [newOrder, setNewOrder] = useState({
    facility_id: '',
    supplier_id: '',
    order_date: new Date().toISOString().split('T')[0],
    expected_delivery_date: '',
    notes: '',
    items: [{ medication_id: '', quantity_ordered: '', unit_cost: '', batch_number: '', expiry_date: '' }],
  });
  const [filters, setFilters] = useState({ 
    status: '', 
    supplier_id: '',
    facility_id: '',
    start_date: '',
    end_date: '',
  });
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchOrders();
    fetchSuppliers();
    fetchMedications();
    fetchFacilities();
  }, [filters]);

  // Real-time updates via Socket.IO
  useEffect(() => {
    if (!socket) return;

    const handleInventoryUpdate = (data) => {
      console.log('📦 Inventory order updated:', data);
      fetchOrders(); // Refresh orders list
    };

    socket.on('inventoryUpdated', handleInventoryUpdate);

    return () => {
      socket.off('inventoryUpdated', handleInventoryUpdate);
    };
  }, [socket]);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const queryParams = new URLSearchParams();
      if (filters.status) queryParams.append('status', filters.status);
      if (filters.supplier_id) queryParams.append('supplier_id', filters.supplier_id);
      if (filters.facility_id) queryParams.append('facility_id', filters.facility_id);
      if (filters.start_date) queryParams.append('start_date', filters.start_date);
      if (filters.end_date) queryParams.append('end_date', filters.end_date);

      const response = await fetch(
        `${API_BASE_URL}/inventory/orders?${queryParams.toString()}`,
        {
          headers: {
            ...(token && { Authorization: `Bearer ${token}` }),
          },
        }
      );
      const data = await response.json();

      if (data.success) {
        setOrders(data.data);
      } else {
        throw new Error(data.message);
      }
    } catch (error) {
      console.error('Error fetching orders:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchSuppliers = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE_URL}/inventory/suppliers`, {
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      });
      const data = await response.json();
      if (data.success) setSuppliers(data.data);
    } catch (error) {
      console.error('Error fetching suppliers:', error);
    }
  };

  const fetchMedications = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/medications`);
      const data = await response.json();
      if (data.success) setMedications(data.data);
    } catch (error) {
      console.error('Error fetching medications:', error);
    }
  };

  const fetchFacilities = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/facilities`);
      const data = await response.json();
      if (data.success) setFacilities(data.data);
    } catch (error) {
      console.error('Error fetching facilities:', error);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'received':
        return { bg: '#28a745', text: 'white', icon: <CheckCircle2 size={14} /> };
      case 'in_transit':
        return { bg: '#17a2b8', text: 'white', icon: <Truck size={14} /> };
      case 'ordered':
        return { bg: '#007bff', text: 'white', icon: <Package size={14} /> };
      case 'pending':
        return { bg: '#ffc107', text: '#333', icon: <Clock size={14} /> };
      case 'partial':
        return { bg: '#fd7e14', text: 'white', icon: <Package size={14} /> };
      case 'cancelled':
        return { bg: '#dc3545', text: 'white', icon: <XCircle size={14} /> };
      default:
        return { bg: '#6c757d', text: 'white', icon: <Package size={14} /> };
    }
  };

  const getStatusLabel = (status) => {
    const labels = {
      pending: 'Pending',
      ordered: 'Ordered',
      in_transit: 'In Transit',
      received: 'Received',
      partial: 'Partial',
      cancelled: 'Cancelled'
    };
    return labels[status] || status;
  };

  const canChangeStatus = (currentStatus) => {
    // Can change status if not received or cancelled
    return currentStatus !== 'received' && currentStatus !== 'cancelled';
  };

  const getNextStatusOptions = (currentStatus) => {
    const options = {
      pending: ['ordered', 'cancelled'],
      ordered: ['in_transit', 'cancelled'],
      in_transit: ['received', 'partial', 'cancelled'],
      partial: ['received', 'cancelled'],
      received: [], // Cannot change
      cancelled: [] // Cannot change
    };
    return options[currentStatus] || [];
  };

  const handleStatusChange = async () => {
    if (!selectedOrder || !statusChange.status) return;

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(
        `${API_BASE_URL}/inventory/orders/${selectedOrder.order_id}/status`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(token && { Authorization: `Bearer ${token}` }),
          },
          body: JSON.stringify({
            status: statusChange.status,
            notes: statusChange.notes || null,
          }),
        }
      );

      const data = await response.json();

      if (data.success) {
        setToast({
          message: `Order status updated to ${getStatusLabel(statusChange.status)}`,
          type: 'success',
        });
        setShowStatusModal(false);
        setStatusChange({ status: '', notes: '' });
        fetchOrders();
        // Refresh selected order if modal is open
        if (showModal && selectedOrder) {
          const detailResponse = await fetch(
            `${API_BASE_URL}/inventory/orders/${selectedOrder.order_id}`,
            {
              headers: {
                ...(token && { Authorization: `Bearer ${token}` }),
              },
            }
          );
          const detailData = await detailResponse.json();
          if (detailData.success) {
            setSelectedOrder(detailData.data);
          }
        }
      } else {
        throw new Error(data.message);
      }
    } catch (error) {
      console.error('Error updating order status:', error);
      setToast({
        message: 'Failed to update order status: ' + error.message,
        type: 'error',
      });
    }
  };

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const handleAddOrderItem = () => {
    setNewOrder({
      ...newOrder,
      items: [...newOrder.items, { medication_id: '', quantity_ordered: '', unit_cost: '', batch_number: '', expiry_date: '' }],
    });
  };

  const handleRemoveOrderItem = (index) => {
    if (newOrder.items.length > 1) {
      const newItems = newOrder.items.filter((_, i) => i !== index);
      setNewOrder({ ...newOrder, items: newItems });
    }
  };

  const handleOrderItemChange = (index, field, value) => {
    const newItems = [...newOrder.items];
    newItems[index] = { ...newItems[index], [field]: value };
    setNewOrder({ ...newOrder, items: newItems });
  };

  const calculateTotalCost = () => {
    return newOrder.items.reduce((total, item) => {
      const quantity = parseFloat(item.quantity_ordered) || 0;
      const cost = parseFloat(item.unit_cost) || 0;
      return total + (quantity * cost);
    }, 0);
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();

    // Validation
    if (!newOrder.facility_id || !newOrder.supplier_id) {
      setToast({ message: 'Please select facility and supplier', type: 'error' });
      return;
    }

    if (newOrder.items.length === 0 || newOrder.items.some(item => !item.medication_id || !item.quantity_ordered)) {
      setToast({ message: 'Please add at least one item with medication and quantity', type: 'error' });
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const orderData = {
        facility_id: newOrder.facility_id,
        supplier_id: newOrder.supplier_id,
        order_date: newOrder.order_date,
        expected_delivery_date: newOrder.expected_delivery_date || null,
        notes: newOrder.notes || null,
        items: newOrder.items
          .filter(item => item.medication_id && item.quantity_ordered)
          .map(item => ({
            medication_id: item.medication_id,
            quantity_ordered: parseInt(item.quantity_ordered),
            unit_cost: item.unit_cost ? parseFloat(item.unit_cost) : null,
            batch_number: item.batch_number || null,
            expiry_date: item.expiry_date || null,
          })),
      };

      const response = await fetch(`${API_BASE_URL}/inventory/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify(orderData),
      });

      const data = await response.json();

      if (data.success) {
        setToast({
          message: `Purchase order created successfully! Total: ₱${calculateTotalCost().toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
          type: 'success',
        });
        setShowModal(false);
        setNewOrder({
          facility_id: '',
          supplier_id: '',
          order_date: new Date().toISOString().split('T')[0],
          expected_delivery_date: '',
          notes: '',
          items: [{ medication_id: '', quantity_ordered: '', unit_cost: '', batch_number: '', expiry_date: '' }],
        });
        fetchOrders();
      } else {
        throw new Error(data.message);
      }
    } catch (error) {
      console.error('Error creating order:', error);
      setToast({ message: 'Failed to create order: ' + error.message, type: 'error' });
    }
  };

  return (
    <div style={{ padding: '20px', backgroundColor: 'white', minHeight: '100vh', paddingTop: '100px' }}>
      {/* Header */}
      <div style={{ 
        marginBottom: '30px', 
        background: 'linear-gradient(to right, #D84040, #A31D1D)', 
        padding: '30px', 
        borderRadius: '12px', 
        boxShadow: '0 4px 15px rgba(216, 64, 64, 0.2)' 
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: '0 0 5px 0', color: 'white', fontSize: '24px', fontWeight: 'bold' }}>
              Purchase Orders
            </h2>
            <p style={{ margin: 0, color: '#F8F2DE', fontSize: '16px' }}>
              Manage inventory purchase orders
            </p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            style={{
              padding: '10px 16px',
              background: '#ECDCBF',
              color: '#A31D1D',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: '500',
              display: 'flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            <Plus size={16} />
            Create Order
          </button>
        </div>
      </div>

      {/* Search and Filters */}
      <div style={{ 
        background: 'white', 
        padding: '20px', 
        borderRadius: '8px', 
        marginBottom: '20px',
        boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
      }}>
        {/* Search Bar */}
        <div style={{ marginBottom: '20px' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={18}
              color="#6c757d"
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
              }}
            />
            <input
              type="text"
              placeholder="Search by order ID, supplier, or facility..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px 8px 36px',
                border: '1px solid #ced4da',
                borderRadius: '4px',
                maxWidth: '500px',
              }}
            />
          </div>
        </div>

        {/* Advanced Filters */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>
              Status
            </label>
            <select
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value })}
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ced4da',
                borderRadius: '4px',
              }}
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="ordered">Ordered</option>
              <option value="in_transit">In Transit</option>
              <option value="received">Received</option>
              <option value="partial">Partial</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>
              Supplier
            </label>
            <select
              value={filters.supplier_id}
              onChange={(e) => setFilters({ ...filters, supplier_id: e.target.value })}
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ced4da',
                borderRadius: '4px',
              }}
            >
              <option value="">All Suppliers</option>
              {suppliers.map((supplier) => (
                <option key={supplier.supplier_id} value={supplier.supplier_id}>
                  {supplier.supplier_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>
              Facility
            </label>
            <select
              value={filters.facility_id}
              onChange={(e) => setFilters({ ...filters, facility_id: e.target.value })}
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ced4da',
                borderRadius: '4px',
              }}
            >
              <option value="">All Facilities</option>
              {facilities.map((facility) => (
                <option key={facility.facility_id} value={facility.facility_id}>
                  {facility.facility_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>
              Start Date
            </label>
            <input
              type="date"
              value={filters.start_date}
              onChange={(e) => setFilters({ ...filters, start_date: e.target.value })}
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ced4da',
                borderRadius: '4px',
              }}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>
              End Date
            </label>
            <input
              type="date"
              value={filters.end_date}
              onChange={(e) => setFilters({ ...filters, end_date: e.target.value })}
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ced4da',
                borderRadius: '4px',
              }}
            />
          </div>
        </div>
      </div>

      {/* Orders List */}
      <div style={{ display: 'grid', gap: '15px' }}>
        {loading ? (
          <p style={{ textAlign: 'center', padding: '20px' }}>Loading orders...</p>
        ) : orders.length === 0 ? (
          <p style={{ textAlign: 'center', padding: '20px', color: '#6c757d' }}>
            No orders found
          </p>
        ) : (
          orders
            .filter((order) => {
              if (!searchTerm) return true;
              const searchLower = searchTerm.toLowerCase();
              return (
                order.order_id?.toLowerCase().includes(searchLower) ||
                order.supplier_name?.toLowerCase().includes(searchLower) ||
                order.facility_name?.toLowerCase().includes(searchLower)
              );
            })
            .map((order) => {
            const statusColor = getStatusColor(order.status);
            return (
              <div
                key={order.order_id}
                style={{
                  background: 'white',
                  padding: '20px',
                  borderRadius: '8px',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '15px' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                      <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold' }}>
                        Order #{order.order_id.substring(0, 8)}
                      </h3>
                      <span
                        style={{
                          padding: '4px 12px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          fontWeight: 'bold',
                          background: statusColor.bg,
                          color: statusColor.text,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        {statusColor.icon}
                        {getStatusLabel(order.status).toUpperCase()}
                      </span>
                    </div>
                    <div style={{ fontSize: '14px', color: '#6c757d' }}>
                      <div>Supplier: {order.supplier_name}</div>
                      <div>Facility: {order.facility_name}</div>
                      <div>Order Date: {new Date(order.order_date).toLocaleDateString()}</div>
                      {order.expected_delivery_date && (
                        <div>Expected Delivery: {new Date(order.expected_delivery_date).toLocaleDateString()}</div>
                      )}
                      {order.total_cost && (
                        <div style={{ fontWeight: 'bold', color: '#333', marginTop: '5px' }}>
                          Total Cost: ₱{parseFloat(order.total_cost).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {canChangeStatus(order.status) && (
                      <button
                        onClick={() => {
                          setSelectedOrder(order);
                          setStatusChange({ status: '', notes: '' });
                          setShowStatusModal(true);
                        }}
                        style={{
                          padding: '8px 12px',
                          background: '#28a745',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '12px',
                        }}
                        title="Change Status"
                      >
                        <Edit size={14} />
                        Change Status
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        try {
                          const token = localStorage.getItem('token');
                          const response = await fetch(`${API_BASE_URL}/inventory/orders/${order.order_id}`, {
                            headers: {
                              ...(token && { Authorization: `Bearer ${token}` }),
                            },
                          });
                          const data = await response.json();
                          if (data.success) {
                            setSelectedOrder(data.data);
                            setShowModal(true);
                          }
                        } catch (error) {
                          console.error('Error fetching order details:', error);
                        }
                      }}
                      style={{
                        padding: '8px 12px',
                        background: '#007bff',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '12px',
                      }}
                    >
                      <Eye size={14} />
                      View Details
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create Order Modal */}
      {showModal && !selectedOrder && (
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
              maxWidth: '900px',
              maxHeight: '90vh',
              overflow: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ margin: 0 }}>Create Purchase Order</h2>
              <button
                onClick={() => {
                  setShowModal(false);
                  setNewOrder({
                    facility_id: '',
                    supplier_id: '',
                    order_date: new Date().toISOString().split('T')[0],
                    expected_delivery_date: '',
                    notes: '',
                    items: [{ medication_id: '', quantity_ordered: '', unit_cost: '', batch_number: '', expiry_date: '' }],
                  });
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '5px',
                }}
              >
                <X size={24} color="#6c757d" />
              </button>
            </div>

            <form onSubmit={handleCreateOrder}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '15px', marginBottom: '20px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                    Facility <span style={{ color: 'red' }}>*</span>
                  </label>
                  <select
                    value={newOrder.facility_id}
                    onChange={(e) => setNewOrder({ ...newOrder, facility_id: e.target.value })}
                    required
                    style={{
                      width: '100%',
                      padding: '8px',
                      border: '1px solid #ced4da',
                      borderRadius: '4px',
                    }}
                  >
                    <option value="">Select facility</option>
                    {facilities.map((facility) => (
                      <option key={facility.facility_id} value={facility.facility_id}>
                        {facility.facility_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                    Supplier <span style={{ color: 'red' }}>*</span>
                  </label>
                  <select
                    value={newOrder.supplier_id}
                    onChange={(e) => setNewOrder({ ...newOrder, supplier_id: e.target.value })}
                    required
                    style={{
                      width: '100%',
                      padding: '8px',
                      border: '1px solid #ced4da',
                      borderRadius: '4px',
                    }}
                  >
                    <option value="">Select supplier</option>
                    {suppliers.filter(s => s.is_active !== 0).map((supplier) => (
                      <option key={supplier.supplier_id} value={supplier.supplier_id}>
                        {supplier.supplier_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                    Order Date <span style={{ color: 'red' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={newOrder.order_date}
                    onChange={(e) => setNewOrder({ ...newOrder, order_date: e.target.value })}
                    required
                    style={{
                      width: '100%',
                      padding: '8px',
                      border: '1px solid #ced4da',
                      borderRadius: '4px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                    Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    value={newOrder.expected_delivery_date}
                    onChange={(e) => setNewOrder({ ...newOrder, expected_delivery_date: e.target.value })}
                    min={newOrder.order_date}
                    style={{
                      width: '100%',
                      padding: '8px',
                      border: '1px solid #ced4da',
                      borderRadius: '4px',
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <strong>Order Items <span style={{ color: 'red' }}>*</span></strong>
                  <button
                    type="button"
                    onClick={handleAddOrderItem}
                    style={{
                      padding: '6px 12px',
                      background: '#28a745',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '12px',
                    }}
                  >
                    <Plus size={14} />
                    Add Item
                  </button>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #dee2e6', background: '#f8f9fa' }}>
                        <th style={{ padding: '10px', textAlign: 'left' }}>Medication</th>
                        <th style={{ padding: '10px', textAlign: 'right' }}>Quantity</th>
                        <th style={{ padding: '10px', textAlign: 'right' }}>Unit Cost</th>
                        <th style={{ padding: '10px', textAlign: 'left' }}>Batch Number</th>
                        <th style={{ padding: '10px', textAlign: 'left' }}>Expiry Date</th>
                        <th style={{ padding: '10px', textAlign: 'center' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {newOrder.items.map((item, index) => (
                        <tr key={index} style={{ borderBottom: '1px solid #dee2e6' }}>
                          <td style={{ padding: '10px' }}>
                            <select
                              value={item.medication_id}
                              onChange={(e) => handleOrderItemChange(index, 'medication_id', e.target.value)}
                              required
                              style={{
                                width: '100%',
                                padding: '6px',
                                border: '1px solid #ced4da',
                                borderRadius: '4px',
                                minWidth: '200px',
                              }}
                            >
                              <option value="">Select medication</option>
                              {medications
                                .filter((med) => med.active !== false)
                                .map((med) => (
                                  <option key={med.medication_id} value={med.medication_id}>
                                    {med.medication_name}
                                    {med.generic_name ? ` (${med.generic_name})` : ''}
                                    {med.strength ? ` - ${med.strength}` : ''}
                                    {med.form ? ` [${med.form}]` : ''}
                                  </option>
                                ))}
                            </select>
                          </td>
                          <td style={{ padding: '10px' }}>
                            <input
                              type="number"
                              value={item.quantity_ordered}
                              onChange={(e) => handleOrderItemChange(index, 'quantity_ordered', e.target.value)}
                              required
                              min="1"
                              style={{
                                width: '100px',
                                padding: '6px',
                                border: '1px solid #ced4da',
                                borderRadius: '4px',
                                textAlign: 'right',
                              }}
                              placeholder="Qty"
                            />
                          </td>
                          <td style={{ padding: '10px' }}>
                            <input
                              type="number"
                              value={item.unit_cost}
                              onChange={(e) => handleOrderItemChange(index, 'unit_cost', e.target.value)}
                              min="0"
                              step="0.01"
                              style={{
                                width: '120px',
                                padding: '6px',
                                border: '1px solid #ced4da',
                                borderRadius: '4px',
                                textAlign: 'right',
                              }}
                              placeholder="₱0.00"
                            />
                          </td>
                          <td style={{ padding: '10px' }}>
                            <input
                              type="text"
                              value={item.batch_number}
                              onChange={(e) => handleOrderItemChange(index, 'batch_number', e.target.value)}
                              style={{
                                width: '150px',
                                padding: '6px',
                                border: '1px solid #ced4da',
                                borderRadius: '4px',
                              }}
                              placeholder="Batch #"
                            />
                          </td>
                          <td style={{ padding: '10px' }}>
                            <input
                              type="date"
                              value={item.expiry_date}
                              onChange={(e) => handleOrderItemChange(index, 'expiry_date', e.target.value)}
                              style={{
                                width: '150px',
                                padding: '6px',
                                border: '1px solid #ced4da',
                                borderRadius: '4px',
                              }}
                            />
                          </td>
                          <td style={{ padding: '10px', textAlign: 'center' }}>
                            {newOrder.items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOrderItem(index)}
                                style={{
                                  padding: '4px 8px',
                                  background: '#dc3545',
                                  color: 'white',
                                  border: 'none',
                                  borderRadius: '4px',
                                  cursor: 'pointer',
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ marginTop: '15px', padding: '10px', background: '#f8f9fa', borderRadius: '4px', textAlign: 'right' }}>
                  <strong>Total Cost: ₱{calculateTotalCost().toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                  Notes
                </label>
                <textarea
                  value={newOrder.notes}
                  onChange={(e) => setNewOrder({ ...newOrder, notes: e.target.value })}
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '8px',
                    border: '1px solid #ced4da',
                    borderRadius: '4px',
                    resize: 'vertical',
                  }}
                  placeholder="Additional notes about this order..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setNewOrder({
                      facility_id: '',
                      supplier_id: '',
                      order_date: new Date().toISOString().split('T')[0],
                      expected_delivery_date: '',
                      notes: '',
                      items: [{ medication_id: '', quantity_ordered: '', unit_cost: '', batch_number: '', expiry_date: '' }],
                    });
                  }}
                  style={{
                    padding: '8px 16px',
                    background: '#6c757d',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: '8px 16px',
                    background: '#007bff',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                  }}
                >
                  Create Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {showModal && selectedOrder && (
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
              maxWidth: '900px',
              maxHeight: '90vh',
              overflow: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div>
                <h2 style={{ margin: '0 0 5px 0' }}>Order Details</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '5px' }}>
                  <span
                    style={{
                      padding: '4px 12px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      background: getStatusColor(selectedOrder.status).bg,
                      color: getStatusColor(selectedOrder.status).text,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    {getStatusColor(selectedOrder.status).icon}
                    {getStatusLabel(selectedOrder.status).toUpperCase()}
                  </span>
                  {canChangeStatus(selectedOrder.status) && (
                    <button
                      onClick={() => {
                        setShowModal(false);
                        setShowStatusModal(true);
                      }}
                      style={{
                        padding: '4px 8px',
                        background: '#28a745',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '11px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <Edit size={12} />
                      Change Status
                    </button>
                  )}
                </div>
              </div>
              <button
                onClick={() => {
                  setShowModal(false);
                  setSelectedOrder(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '5px',
                }}
              >
                <X size={24} color="#6c757d" />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '20px', marginBottom: '20px' }}>
              <div>
                <strong>Order ID:</strong>
                <div style={{ color: '#6c757d' }}>{selectedOrder.order_id}</div>
              </div>
              <div>
                <strong>Supplier:</strong>
                <div style={{ color: '#6c757d' }}>{selectedOrder.supplier_name}</div>
              </div>
              <div>
                <strong>Facility:</strong>
                <div style={{ color: '#6c757d' }}>{selectedOrder.facility_name}</div>
              </div>
              <div>
                <strong>Order Date:</strong>
                <div style={{ color: '#6c757d' }}>
                  {new Date(selectedOrder.order_date).toLocaleDateString()}
                </div>
              </div>
              {selectedOrder.expected_delivery_date && (
                <div>
                  <strong>Expected Delivery:</strong>
                  <div style={{ color: '#6c757d' }}>
                    {new Date(selectedOrder.expected_delivery_date).toLocaleDateString()}
                  </div>
                </div>
              )}
              {selectedOrder.total_cost && (
                <div>
                  <strong>Total Cost:</strong>
                  <div style={{ color: '#6c757d', fontWeight: 'bold' }}>
                    ₱{parseFloat(selectedOrder.total_cost).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              )}
              {selectedOrder.ordered_by_name && (
                <div>
                  <strong>Ordered By:</strong>
                  <div style={{ color: '#6c757d' }}>{selectedOrder.ordered_by_name}</div>
                </div>
              )}
              {selectedOrder.received_by_name && (
                <div>
                  <strong>Received By:</strong>
                  <div style={{ color: '#6c757d' }}>{selectedOrder.received_by_name}</div>
                </div>
              )}
            </div>

            {selectedOrder.items && selectedOrder.items.length > 0 && (
              <div style={{ marginBottom: '20px' }}>
                <strong style={{ display: 'block', marginBottom: '10px' }}>Order Items:</strong>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #dee2e6', background: '#f8f9fa' }}>
                        <th style={{ padding: '10px', textAlign: 'left' }}>Medication</th>
                        <th style={{ padding: '10px', textAlign: 'right' }}>Ordered</th>
                        <th style={{ padding: '10px', textAlign: 'right' }}>Received</th>
                        <th style={{ padding: '10px', textAlign: 'right' }}>Unit Cost</th>
                        <th style={{ padding: '10px', textAlign: 'left' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedOrder.items.map((item) => (
                        <tr key={item.order_item_id} style={{ borderBottom: '1px solid #dee2e6' }}>
                          <td style={{ padding: '10px' }}>{item.medication_name}</td>
                          <td style={{ padding: '10px', textAlign: 'right' }}>{item.quantity_ordered}</td>
                          <td style={{ padding: '10px', textAlign: 'right' }}>{item.quantity_received || 0}</td>
                          <td style={{ padding: '10px', textAlign: 'right' }}>
                            {item.unit_cost ? `₱${parseFloat(item.unit_cost).toFixed(2)}` : '-'}
                          </td>
                          <td style={{ padding: '10px' }}>
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                background: getStatusColor(item.status || 'pending').bg,
                                color: getStatusColor(item.status || 'pending').text,
                              }}
                            >
                              {getStatusLabel(item.status || 'pending')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selectedOrder.notes && (
              <div style={{ marginBottom: '20px' }}>
                <strong>Notes:</strong>
                <div style={{ color: '#6c757d', whiteSpace: 'pre-wrap', marginTop: '5px' }}>
                  {selectedOrder.notes}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Status Change Modal */}
      {showStatusModal && selectedOrder && (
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
            zIndex: 1001,
          }}
        >
          <div
            style={{
              background: 'white',
              padding: '30px',
              borderRadius: '8px',
              width: '90%',
              maxWidth: '500px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ margin: 0 }}>Change Order Status</h2>
              <button
                onClick={() => {
                  setShowStatusModal(false);
                  setStatusChange({ status: '', notes: '' });
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '5px',
                }}
              >
                <X size={24} color="#6c757d" />
              </button>
            </div>

            <div style={{ marginBottom: '15px' }}>
              <div style={{ marginBottom: '8px', color: '#6c757d' }}>
                Order: {selectedOrder.order_id.substring(0, 8)}
              </div>
              <div style={{ marginBottom: '8px', color: '#6c757d' }}>
                Current Status: <strong>{getStatusLabel(selectedOrder.status)}</strong>
              </div>
            </div>

            <div style={{ marginBottom: '15px' }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                New Status <span style={{ color: 'red' }}>*</span>
              </label>
              <select
                value={statusChange.status}
                onChange={(e) => setStatusChange({ ...statusChange, status: e.target.value })}
                style={{
                  width: '100%',
                  padding: '8px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                }}
              >
                <option value="">Select new status...</option>
                {getNextStatusOptions(selectedOrder.status).map((status) => (
                  <option key={status} value={status}>
                    {getStatusLabel(status)}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                Notes (Optional)
              </label>
              <textarea
                value={statusChange.notes}
                onChange={(e) => setStatusChange({ ...statusChange, notes: e.target.value })}
                placeholder="Add notes about this status change..."
                rows={3}
                style={{
                  width: '100%',
                  padding: '8px',
                  border: '1px solid #ced4da',
                  borderRadius: '4px',
                  resize: 'vertical',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => {
                  setShowStatusModal(false);
                  setStatusChange({ status: '', notes: '' });
                }}
                style={{
                  padding: '8px 16px',
                  background: '#6c757d',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleStatusChange}
                disabled={!statusChange.status}
                style={{
                  padding: '8px 16px',
                  background: statusChange.status ? '#28a745' : '#6c757d',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: statusChange.status ? 'pointer' : 'not-allowed',
                  opacity: statusChange.status ? 1 : 0.6,
                }}
              >
                Update Status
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
            background: toast.type === 'success' ? '#28a745' : '#dc3545',
            color: 'white',
            padding: '16px 20px',
            borderRadius: '8px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            zIndex: 9999,
          }}
        >
          {toast.type === 'success' ? <CheckCircle size={20} /> : <X size={20} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default InventoryOrders;


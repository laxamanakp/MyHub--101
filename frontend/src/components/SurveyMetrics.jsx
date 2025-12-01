import React, { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, Users, Star, Calendar, List, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../config/api.js';

const SurveyMetrics = ({ socket }) => {
  const navigate = useNavigate();
  const [metrics, setMetrics] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [facilities, setFacilities] = useState([]);
  const [filters, setFilters] = useState({
    facility_id: '',
    period_start: '',
    period_end: '',
  });

  useEffect(() => {
    fetchFacilities();
    fetchSummary();
    fetchMetrics();
  }, []);

  const fetchFacilities = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE_URL}/facilities?is_active=1`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setFacilities(data.data || []);
        }
      }
    } catch (error) {
      console.error('Error fetching facilities:', error);
    }
  };

  const fetchSummary = async () => {
    try {
      const token = localStorage.getItem('token');
      const url = new URL(`${API_BASE_URL}/survey-metrics/summary`);
      if (filters.facility_id) {
        url.searchParams.append('facility_id', filters.facility_id);
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setSummary(data.data);
        }
      }
    } catch (error) {
      console.error('Error fetching summary:', error);
    }
  };

  const fetchMetrics = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const url = new URL(`${API_BASE_URL}/survey-metrics`);
      
      if (filters.facility_id) {
        url.searchParams.append('facility_id', filters.facility_id);
      }
      if (filters.period_start) {
        url.searchParams.append('period_start', filters.period_start);
      }
      if (filters.period_end) {
        url.searchParams.append('period_end', filters.period_end);
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setMetrics(data.data || []);
        }
      }
    } catch (error) {
      console.error('Error fetching metrics:', error);
    } finally {
      setLoading(false);
    }
  };

  const calculateMetrics = async () => {
    if (!filters.period_start || !filters.period_end) {
      alert('Please select both start and end dates');
      return;
    }

    try {
      setCalculating(true);
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE_URL}/survey-metrics/calculate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          facility_id: filters.facility_id || null,
          period_start: filters.period_start,
          period_end: filters.period_end,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        alert('Metrics calculated successfully!');
        fetchMetrics();
        fetchSummary();
      } else {
        alert(data.message || 'Failed to calculate metrics');
      }
    } catch (error) {
      console.error('Error calculating metrics:', error);
      alert('Failed to calculate metrics');
    } finally {
      setCalculating(false);
    }
  };

  const handleFilterChange = (name, value) => {
    setFilters((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const applyFilters = () => {
    fetchMetrics();
    fetchSummary();
  };

  const getSatisfactionColor = (value) => {
    if (value >= 4) return '#28a745';
    if (value >= 3) return '#ffc107';
    return '#dc3545';
  };

  const styles = {
    pageContainer: {
      padding: '20px',
      fontFamily: 'Arial, sans-serif',
      backgroundColor: '#f5f5f5',
      minHeight: '100vh',
    },
    headerCard: {
      marginBottom: '30px',
      background: 'linear-gradient(to right, #D84040, #A31D1D)',
      padding: '30px',
      borderRadius: '12px',
      boxShadow: '0 4px 15px rgba(216, 64, 64, 0.2)',
      marginTop: '80px',
    },
    headerContent: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    headerTitle: {
      margin: '0 0 5px 0',
      color: 'white',
      fontSize: '24px',
      fontWeight: 'bold',
    },
    headerSubtitle: {
      margin: 0,
      color: '#F8F2DE',
      fontSize: '16px',
    },
    headerButton: {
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
      gap: '6px',
      fontSize: '14px',
    },
    card: {
      backgroundColor: 'white',
      borderRadius: '12px',
      padding: '20px',
      marginBottom: '20px',
      boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
    },
    cardTitle: {
      marginTop: 0,
      marginBottom: '16px',
      fontSize: '18px',
      color: '#333',
    },
    filtersRow: {
      display: 'flex',
      gap: '15px',
      flexWrap: 'wrap',
      alignItems: 'flex-end',
    },
    filterGroup: {
      flex: 1,
      minWidth: '200px',
    },
    label: {
      display: 'block',
      marginBottom: '6px',
      fontSize: '14px',
      fontWeight: '600',
      color: '#555',
    },
    input: {
      width: '100%',
      padding: '10px',
      border: '1px solid #ddd',
      borderRadius: '6px',
      fontSize: '14px',
      backgroundColor: 'white',
    },
    actionButtons: {
      display: 'flex',
      gap: '10px',
      flexWrap: 'wrap',
    },
    primaryButton: {
      background: '#D84040',
      color: 'white',
      border: 'none',
      padding: '10px 20px',
      borderRadius: '6px',
      cursor: 'pointer',
      fontSize: '14px',
      fontWeight: '500',
      minWidth: '140px',
    },
    secondaryButton: {
      background: '#28a745',
      color: 'white',
      border: 'none',
      padding: '10px 20px',
      borderRadius: '6px',
      cursor: 'pointer',
      fontSize: '14px',
      fontWeight: '500',
      minWidth: '160px',
    },
    statGrid: {
      display: 'flex',
      gap: '20px',
      flexWrap: 'wrap',
    },
    statCard: {
      background: 'white',
      borderRadius: '12px',
      padding: '24px',
      boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
      flex: '1 1 220px',
      minWidth: '200px',
    },
    statHeader: {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      marginBottom: '12px',
    },
    statIcon: {
      borderRadius: '8px',
      padding: '10px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    },
    statTitle: {
      margin: 0,
      fontSize: '14px',
      color: '#666',
      fontWeight: '600',
    },
    statValue: {
      fontSize: '32px',
      fontWeight: 'bold',
      color: '#333',
      marginBottom: '4px',
    },
    statSubtitle: {
      margin: 0,
      fontSize: '12px',
      color: '#999',
    },
    tableWrapper: {
      overflowX: 'auto',
    },
    table: {
      width: '100%',
      borderCollapse: 'collapse',
    },
    tableHeadCell: {
      padding: '12px',
      textAlign: 'left',
      fontSize: '14px',
      fontWeight: '600',
      background: '#f8f9fa',
      borderBottom: '2px solid #dee2e6',
      color: '#555',
    },
    tableCell: {
      padding: '12px',
      fontSize: '14px',
      color: '#444',
      borderBottom: '1px solid #dee2e6',
    },
    tableCellCenter: {
      padding: '12px',
      fontSize: '14px',
      color: '#444',
      borderBottom: '1px solid #dee2e6',
      textAlign: 'center',
    },
    emptyState: {
      color: '#999',
      textAlign: 'center',
      padding: '40px',
    },
    loadingState: {
      padding: '20px',
      textAlign: 'center',
      color: '#666',
    },
  };

  const StatCard = ({ icon: Icon, title, value, subtitle, color = '#D84040' }) => (
    <div style={styles.statCard}>
      <div style={styles.statHeader}>
        <div
          style={{
            ...styles.statIcon,
            background: `${color}20`,
          }}
        >
          <Icon size={24} color={color} />
        </div>
        <h3 style={styles.statTitle}>{title}</h3>
      </div>
      <div style={styles.statValue}>
        {value !== null && value !== undefined ? (
          typeof value === 'number' ? (
            value.toFixed(2)
          ) : (
            value
          )
        ) : (
          'N/A'
        )}
      </div>
      {subtitle && <p style={styles.statSubtitle}>{subtitle}</p>}
    </div>
  );

  return (
    <div style={styles.pageContainer}>
      <div style={styles.headerCard}>
        <div style={styles.headerContent}>
          <div>
            <h2 style={styles.headerTitle}>Survey Metrics & Analytics</h2>
            <p style={styles.headerSubtitle}>View patient satisfaction metrics and trends</p>
          </div>
          <button
            onClick={() => navigate('/survey-responses')}
            style={styles.headerButton}
            onMouseEnter={(e) => {
              e.target.style.background = '#F8F2DE';
              e.target.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={(e) => {
              e.target.style.background = '#ECDCBF';
              e.target.style.transform = 'translateY(0)';
            }}
          >
            <List size={18} />
            View All Responses
            <ArrowRight size={16} />
          </button>
        </div>
      </div>

      <div style={styles.card}>
        <h3 style={styles.cardTitle}>Filters</h3>
        <div style={styles.filtersRow}>
          <div style={styles.filterGroup}>
            <label style={styles.label}>Facility</label>
            <select
              value={filters.facility_id}
              onChange={(e) => handleFilterChange('facility_id', e.target.value)}
              style={styles.input}
            >
              <option value="">All Facilities</option>
              {facilities.map((facility) => (
                <option key={facility.facility_id} value={facility.facility_id}>
                  {facility.facility_name}
                </option>
              ))}
            </select>
          </div>

          <div style={styles.filterGroup}>
            <label style={styles.label}>Start Date</label>
            <input
              type="date"
              value={filters.period_start}
              onChange={(e) => handleFilterChange('period_start', e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.filterGroup}>
            <label style={styles.label}>End Date</label>
            <input
              type="date"
              value={filters.period_end}
              onChange={(e) => handleFilterChange('period_end', e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.actionButtons}>
            <button onClick={applyFilters} style={styles.primaryButton}>
              Apply Filters
            </button>
            <button
              onClick={calculateMetrics}
              disabled={calculating || !filters.period_start || !filters.period_end}
              style={{
                ...styles.secondaryButton,
                background: calculating || !filters.period_start || !filters.period_end ? '#ccc' : '#28a745',
                cursor: calculating ? 'not-allowed' : 'pointer',
              }}
            >
              {calculating ? 'Calculating...' : 'Calculate Metrics'}
            </button>
          </div>
        </div>
      </div>

      {summary && (
        <div style={styles.card}>
          <h3 style={styles.cardTitle}>Overall Statistics</h3>
          <div style={styles.statGrid}>
            <StatCard
              icon={Users}
              title="Total Responses"
              value={summary.statistics?.total_responses || 0}
              color="#D84040"
            />
            <StatCard
              icon={Star}
              title="Avg. Overall Satisfaction"
              value={summary.statistics?.avg_overall || null}
              subtitle="Out of 5"
              color={getSatisfactionColor(summary.statistics?.avg_overall || 0)}
            />
            <StatCard
              icon={Star}
              title="Avg. Staff Rating"
              value={summary.statistics?.avg_staff || null}
              subtitle="Out of 5"
              color="#ffc107"
            />
            <StatCard
              icon={Star}
              title="Avg. Wait Time"
              value={summary.statistics?.avg_wait || null}
              subtitle="Out of 5"
              color="#17a2b8"
            />
            <StatCard
              icon={Star}
              title="Avg. Cleanliness"
              value={summary.statistics?.avg_cleanliness || null}
              subtitle="Out of 5"
              color="#28a745"
            />
            <StatCard
              icon={TrendingUp}
              title="Recommendation Rate"
              value={summary.statistics?.recommendation_rate != null ? `${Number(summary.statistics.recommendation_rate).toFixed(1)}%` : null}
              color="#6f42c1"
            />
          </div>
        </div>
      )}

      <div style={styles.card}>
        <h3 style={styles.cardTitle}>Calculated Metrics</h3>
        {loading ? (
          <p style={styles.loadingState}>Loading metrics...</p>
        ) : metrics.length === 0 ? (
          <p style={styles.emptyState}>
            No metrics found. Calculate metrics for a specific period to see results.
          </p>
        ) : (
          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.tableHeadCell}>Period</th>
                  <th style={styles.tableHeadCell}>Facility</th>
                  <th style={styles.tableHeadCell}>Responses</th>
                  <th style={styles.tableHeadCell}>Avg. Overall</th>
                  <th style={styles.tableHeadCell}>Avg. Staff</th>
                  <th style={styles.tableHeadCell}>Avg. Wait</th>
                  <th style={styles.tableHeadCell}>Avg. Cleanliness</th>
                  <th style={styles.tableHeadCell}>Recommendation %</th>
                  <th style={styles.tableHeadCell}>Calculated</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map((metric) => (
                  <tr key={metric.metric_id}>
                    <td style={styles.tableCell}>
                      {new Date(metric.period_start).toLocaleDateString()} -{' '}
                      {new Date(metric.period_end).toLocaleDateString()}
                    </td>
                    <td style={styles.tableCell}>{metric.facility_name || 'System-wide'}</td>
                    <td style={styles.tableCellCenter}>{metric.total_responses}</td>
                    <td style={styles.tableCellCenter}>
                      {metric.average_overall ? metric.average_overall.toFixed(2) : 'N/A'}
                    </td>
                    <td style={styles.tableCellCenter}>
                      {metric.average_staff ? metric.average_staff.toFixed(2) : 'N/A'}
                    </td>
                    <td style={styles.tableCellCenter}>
                      {metric.average_wait ? metric.average_wait.toFixed(2) : 'N/A'}
                    </td>
                    <td style={styles.tableCellCenter}>
                      {metric.average_cleanliness ? metric.average_cleanliness.toFixed(2) : 'N/A'}
                    </td>
                    <td style={styles.tableCellCenter}>
                      {metric.recommendation_rate != null ? `${Number(metric.recommendation_rate).toFixed(1)}%` : 'N/A'}
                    </td>
                    <td style={styles.tableCell}>{new Date(metric.calculated_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default SurveyMetrics;


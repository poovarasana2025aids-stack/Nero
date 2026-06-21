import React, { useState, useEffect } from 'react';
import { AlertOctagon, Settings, ShieldAlert, CheckCircle, Search, RefreshCw } from 'lucide-react';
import axios from 'axios';

function AlertHistory({ wells, refreshWells }) {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  
  // Configuration states
  const [configWellId, setConfigWellId] = useState('');
  const [warningThreshold, setWarningThreshold] = useState(8.0);
  const [criticalThreshold, setCriticalThreshold] = useState(10.0);
  const [configStatus, setConfigStatus] = useState({ type: '', message: '' });
  const [configLoading, setConfigLoading] = useState(false);

  // Fetch alerts log
  const fetchAlerts = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`http://${window.location.hostname}:8000/alerts/history`);
      setAlerts(res.data);
    } catch (err) {
      console.error('Error fetching alerts log:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
    if (wells && wells.length > 0) {
      setConfigWellId(wells[0].id);
      setWarningThreshold(wells[0].warning || 8.0);
      setCriticalThreshold(wells[0].critical || 10.0);
    }
  }, [wells]);

  // Update thresholds inputs when selecting a different well in configure panel
  const handleConfigWellChange = (wellId) => {
    setConfigWellId(wellId);
    const selected = wells.find(w => w.id === wellId);
    if (selected) {
      setWarningThreshold(selected.warning || 8.0);
      setCriticalThreshold(selected.critical || 10.0);
    }
  };

  // Submit new configurations
  const handleConfigSubmit = async (e) => {
    e.preventDefault();
    setConfigLoading(true);
    setConfigStatus({ type: '', message: '' });
    
    if (Number(criticalThreshold) <= Number(warningThreshold)) {
      setConfigStatus({
        type: 'error',
        message: 'Critical threshold depth must be strictly greater than Warning threshold depth.'
      });
      setConfigLoading(false);
      return;
    }

    try {
      const res = await axios.post(`http://${window.location.hostname}:8000/alerts/configure`, {
        well_id: configWellId,
        warning: Number(warningThreshold),
        critical: Number(criticalThreshold)
      });
      
      setConfigStatus({
        type: 'success',
        message: `Thresholds updated successfully for ${configWellId}!`
      });
      
      // Refresh configurations in parent so mapping colors update
      if (refreshWells) {
        await refreshWells();
      }
    } catch (err) {
      console.error('Failed to configure thresholds:', err);
      setConfigStatus({
        type: 'error',
        message: err.response?.data?.detail || 'Failed to update thresholds.'
      });
    } finally {
      setConfigLoading(false);
    }
  };

  // Filter alerts based on search query and type selector
  const filteredAlerts = alerts.filter(a => {
    const matchesSearch = 
      a.well_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.well_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.message.toLowerCase().includes(searchQuery.toLowerCase());
      
    const matchesType = typeFilter === 'ALL' || a.type === typeFilter;
    
    return matchesSearch && matchesType;
  });

  const getAlertBadgeStyles = (type) => {
    switch (type) {
      case 'CRITICAL':
        return { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)' };
      case 'WARNING':
        return { color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.2)' };
      case 'ANOMALY':
      default:
        return { color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.2)' };
    }
  };

  return (
    <div style={{ padding: '24px', display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '24px' }}>
      
      {/* Left Pane - Alerts History Log */}
      <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '18px', fontWeight: '600', fontFamily: 'var(--font-display)' }}>Alert and Incident Log</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Live updates of station sensor threshold violations and statistical anomalies</p>
          </div>
          <button 
            onClick={fetchAlerts}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '6px',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              padding: '6px 12px',
              borderRadius: '6px',
              fontSize: '12px'
            }}
          >
            <RefreshCw size={14} className={loading ? 'blink-indicator' : ''} /> Refresh
          </button>
        </div>

        {/* Filter Controls */}
        <div style={{ display: 'flex', gap: '12px' }}>
          {/* Search */}
          <div style={{ position: 'relative', flexGrow: 1 }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              placeholder="Search by Well ID, station name or alert message..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '36px' }}
            />
          </div>
          {/* Type Filter */}
          <select 
            value={typeFilter} 
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{ width: '180px', cursor: 'pointer' }}
          >
            <option value="ALL">All Incidents</option>
            <option value="CRITICAL">Critical Alerts</option>
            <option value="WARNING">Warnings</option>
            <option value="ANOMALY">Statistical Anomalies</option>
          </select>
        </div>

        {/* Table Container */}
        <div style={{ overflowX: 'auto', maxHeight: '420px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                <th style={{ padding: '12px 16px' }}>Station Details</th>
                <th style={{ padding: '12px 16px' }}>Type</th>
                <th style={{ padding: '12px 16px' }}>Description</th>
                <th style={{ padding: '12px 16px' }}>Time Triggered</th>
              </tr>
            </thead>
            <tbody>
              {filteredAlerts.length > 0 ? (
                filteredAlerts.map((alert) => {
                  const badge = getAlertBadgeStyles(alert.type);
                  return (
                    <tr key={alert.id} style={{ borderBottom: '1px solid var(--border-color)', background: 'rgba(255,255,255,0.01)' }}>
                      <td style={{ padding: '12px 16px' }}>
                        <div style={{ fontWeight: '600' }}>{alert.well_name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          ID: <span style={{ fontFamily: 'monospace' }}>{alert.well_id}</span> | {alert.region}, {alert.state}
                        </div>
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span style={{ 
                          color: badge.color, 
                          background: badge.bg, 
                          border: badge.border,
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: '600',
                          textTransform: 'uppercase'
                        }}>
                          {alert.type}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', maxWidth: '280px', lineBreak: 'anywhere' }}>
                        {alert.message}
                      </td>
                      <td style={{ padding: '12px 16px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {alert.fired_at}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="4" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No alerts found matching your criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right Pane - Thresholds Configuration */}
      <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', height: 'fit-content' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Settings size={20} style={{ color: 'var(--primary)' }} />
          <h3 style={{ fontSize: '18px', fontWeight: '600', fontFamily: 'var(--font-display)' }}>Configure Limits</h3>
        </div>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
          Define warning and critical threshold values (in meters of water columns) per station to trigger real-time telemetry alerts.
        </p>

        <form onSubmit={handleConfigSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Select Well</label>
            <select 
              value={configWellId} 
              onChange={(e) => handleConfigWellChange(e.target.value)}
              style={{ width: '100%', cursor: 'pointer' }}
            >
              {wells.map(w => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.id})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Warning Threshold (m)
            </label>
            <input 
              type="number" 
              step="0.1" 
              min="0" 
              max="15" 
              value={warningThreshold}
              onChange={(e) => setWarningThreshold(e.target.value)}
              required
            />
            <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Triggers orange alert if water level drops below this value.</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Critical Threshold (m)
            </label>
            <input 
              type="number" 
              step="0.1" 
              min="0" 
              max="15" 
              value={criticalThreshold}
              onChange={(e) => setCriticalThreshold(e.target.value)}
              required
            />
            <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Triggers red alert and pushes Twilio SMS/email alerts.</span>
          </div>

          {configStatus.message && (
            <div style={{ 
              padding: '10px 12px', 
              borderRadius: '6px', 
              fontSize: '12px',
              display: 'flex', 
              alignItems: 'center', 
              gap: '8px',
              background: configStatus.type === 'success' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
              border: configStatus.type === 'success' ? '1px solid rgba(16,185,129,0.2)' : '1px solid rgba(239,68,68,0.2)',
              color: configStatus.type === 'success' ? '#10b981' : '#ef4444'
            }}>
              {configStatus.type === 'success' ? <CheckCircle size={16} /> : <ShieldAlert size={16} />}
              <span>{configStatus.message}</span>
            </div>
          )}

          <button 
            type="submit" 
            disabled={configLoading}
            style={{
              background: 'var(--primary)',
              border: 'none',
              borderRadius: '8px',
              color: '#000000',
              padding: '12px',
              fontSize: '14px',
              fontWeight: '600',
              marginTop: '8px',
              opacity: configLoading ? 0.7 : 1
            }}
          >
            {configLoading ? 'Saving...' : 'Apply Configurations'}
          </button>
        </form>
      </div>

    </div>
  );
}

export default AlertHistory;

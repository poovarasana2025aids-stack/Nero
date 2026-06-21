import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Map, BarChart3, Bell, ClipboardList, Droplet, Radio, AlertTriangle, X } from 'lucide-react';
import MapView from './components/MapView';
import Charts from './components/Charts';
import AlertHistory from './components/AlertHistory';
import InspectionForm from './components/InspectionForm';
import StatsCards from './components/StatsCards';

function App() {
  const [activeTab, setActiveTab] = useState('map');
  const [wells, setWells] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [liveNotification, setLiveNotification] = useState(null);

  // Load baseline data
  const loadData = async () => {
    try {
      const wellsRes = await axios.get(`http://${window.location.hostname}:8000/wells`);
      setWells(wellsRes.data);
      
      const alertsRes = await axios.get(`http://${window.location.hostname}:8000/alerts/history`);
      setAlerts(alertsRes.data);
    } catch (err) {
      console.error("Error loading application states:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Callback triggered by MapView when a WebSocket reading arrives
  const handleLiveReading = (data) => {
    // data: {well_id, name, water_level, timestamp, alert}
    if (data.alert) {
      // Add new alert to top of alert list
      setAlerts((prev) => [
        {
          id: Date.now(), // Local key
          well_id: data.well_id,
          well_name: data.name,
          region: data.region,
          state: data.state,
          type: data.alert.type,
          message: data.alert.message,
          fired_at: data.alert.fired_at
        },
        ...prev
      ]);

      // Trigger user-facing floating banner for critical alerts
      if (data.alert.type === 'CRITICAL' || data.alert.type === 'ANOMALY') {
        setLiveNotification({
          well_id: data.well_id,
          name: data.name,
          type: data.alert.type,
          message: data.alert.message
        });
      }
    }
  };

  return (
    <div className="app-container">
      
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '32px', paddingLeft: '8px' }}>
          <div style={{
            background: 'var(--primary-glow)',
            padding: '8px',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Droplet size={24} style={{ color: 'var(--primary)' }} />
          </div>
          <div>
            <h1 style={{ fontSize: '18px', fontWeight: '800', fontFamily: 'var(--font-display)', letterSpacing: '-0.5px' }}>
              AquaMind AI
            </h1>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase' }}>
              Team Nero - DWLR
            </span>
          </div>
        </div>

        {/* Navigation Items */}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px', flexGrow: 1 }}>
          <button 
            onClick={() => setActiveTab('map')}
            className="glass-panel-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
              padding: '12px 16px',
              borderRadius: '10px',
              border: activeTab === 'map' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid transparent',
              background: activeTab === 'map' ? 'var(--primary-glow)' : 'transparent',
              color: activeTab === 'map' ? 'var(--primary)' : 'var(--text-secondary)',
              textAlign: 'left'
            }}
          >
            <Map size={18} />
            <span style={{ fontSize: '14px', fontWeight: '500' }}>GIS Map View</span>
          </button>

          <button 
            onClick={() => setActiveTab('analytics')}
            className="glass-panel-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
              padding: '12px 16px',
              borderRadius: '10px',
              border: activeTab === 'analytics' ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid transparent',
              background: activeTab === 'analytics' ? 'var(--secondary-glow)' : 'transparent',
              color: activeTab === 'analytics' ? 'var(--secondary)' : 'var(--text-secondary)',
              textAlign: 'left'
            }}
          >
            <BarChart3 size={18} />
            <span style={{ fontSize: '14px', fontWeight: '500' }}>Forecasting</span>
          </button>

          <button 
            onClick={() => setActiveTab('alerts')}
            className="glass-panel-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
              padding: '12px 16px',
              borderRadius: '10px',
              border: activeTab === 'alerts' ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid transparent',
              background: activeTab === 'alerts' ? 'var(--warning-glow)' : 'transparent',
              color: activeTab === 'alerts' ? 'var(--warning)' : 'var(--text-secondary)',
              textAlign: 'left'
            }}
          >
            <Bell size={18} />
            <span style={{ fontSize: '14px', fontWeight: '500' }}>Alert Hub</span>
          </button>

          <button 
            onClick={() => setActiveTab('inspections')}
            className="glass-panel-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
              padding: '12px 16px',
              borderRadius: '10px',
              border: activeTab === 'inspections' ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid transparent',
              background: activeTab === 'inspections' ? 'rgba(255, 255, 255, 0.04)' : 'transparent',
              color: activeTab === 'inspections' ? 'var(--text-primary)' : 'var(--text-secondary)',
              textAlign: 'left'
            }}
          >
            <ClipboardList size={18} />
            <span style={{ fontSize: '14px', fontWeight: '500' }}>Field App (Mobile)</span>
          </button>
        </nav>

        {/* Footer info */}
        <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', fontSize: '11px', color: 'var(--text-muted)' }}>
          <p>Groundwater Intelligence v1.0</p>
          <p style={{ marginTop: '4px' }}>National Aquifer Census</p>
        </div>
      </aside>

      {/* Main Panel Content */}
      <main className="main-content">
        
        {/* Top Control Bar */}
        <header className="top-bar">
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: '700', fontFamily: 'var(--font-display)' }}>
              {activeTab === 'map' && 'GIS Operations Control'}
              {activeTab === 'analytics' && 'Aquifer Analysis & Forecasting'}
              {activeTab === 'alerts' && 'Incident Command System'}
              {activeTab === 'inspections' && 'Field Operations portal'}
            </h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Real-time monitoring of 5M+ national DWLR arrays
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Radio size={14} className="blink-indicator" style={{ color: '#10b981' }} />
              Telemetry: 1s Live Feed
            </span>
          </div>
        </header>

        {/* Dashboard Stat Cards */}
        {loading ? (
          <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
            <span className="blink-indicator" style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>Loading system matrices...</span>
          </div>
        ) : (
          <React.Fragment>
            <StatsCards wells={wells} alerts={alerts} />

            {/* View Switching */}
            <div style={{ flexGrow: 1, overflowY: 'auto' }}>
              {activeTab === 'map' && (
                <MapView 
                  wells={wells} 
                  setWells={setWells} 
                  onLiveReading={handleLiveReading} 
                />
              )}
              {activeTab === 'analytics' && (
                <Charts wells={wells} />
              )}
              {activeTab === 'alerts' && (
                <AlertHistory wells={wells} refreshWells={loadData} />
              )}
              {activeTab === 'inspections' && (
                <InspectionForm wells={wells} />
              )}
            </div>
          </React.Fragment>
        )}
      </main>

      {/* Floating Real-time Alarm Notification Banner */}
      {liveNotification && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 9999,
          width: '320px',
          background: '#ef4444',
          color: '#ffffff',
          borderRadius: '16px',
          padding: '16px',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          animation: 'pulse-ring-danger 2s infinite ease-in-out'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={18} />
              <strong style={{ fontSize: '14px', fontWeight: '700', textTransform: 'uppercase' }}>
                {liveNotification.type} Event
              </strong>
            </div>
            <button 
              onClick={() => setLiveNotification(null)}
              style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', opacity: 0.8 }}
            >
              <X size={16} />
            </button>
          </div>
          <p style={{ fontSize: '12px', lineHeight: '1.4', fontWeight: '500' }}>
            {liveNotification.message}
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
            <button
              onClick={() => {
                setActiveTab('alerts');
                setLiveNotification(null);
              }}
              style={{
                background: '#ffffff',
                border: 'none',
                color: '#ef4444',
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: '600'
              }}
            >
              Acknowledge & View
            </button>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;

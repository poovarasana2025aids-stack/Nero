import React from 'react';
import { Database, AlertCircle, ShieldAlert, Droplet } from 'lucide-react';

function StatsCards({ wells, alerts }) {
  // 1. Total Wells
  const totalWells = wells.length;

  // 2. Critical Wells
  const criticalWells = wells.filter(w => w.status === 'critical').length;

  // 3. Alerts Today
  const todayStr = new Date().toISOString().split('T')[0];
  const alertsToday = alerts.filter(a => a.fired_at && a.fired_at.startsWith(todayStr)).length;

  // 4. Average Water Level
  const levels = wells.map(w => w.water_level).filter(l => l !== null);
  const avgLevel = levels.length > 0 ? (levels.reduce((a, b) => a + b, 0) / levels.length).toFixed(2) : 'N/A';

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(4, 1fr)',
      gap: '20px',
      padding: '0 32px 24px 32px'
    }}>
      {/* Total Wells */}
      <div className="glass-panel" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div style={{ background: 'var(--secondary-glow)', p: '12px', padding: '10px', borderRadius: '12px' }}>
          <Database size={24} style={{ color: 'var(--secondary)' }} />
        </div>
        <div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textTransform: 'uppercase', fontWeight: '500' }}>
            Telemetry Stations
          </span>
          <span style={{ fontSize: '24px', fontWeight: '700', fontFamily: 'var(--font-display)' }}>
            {totalWells}
          </span>
        </div>
      </div>

      {/* Critical Stations */}
      <div className="glass-panel" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div style={{ 
          background: criticalWells > 0 ? 'var(--danger-glow)' : 'rgba(255,255,255,0.03)', 
          padding: '10px', 
          borderRadius: '12px' 
        }}>
          <AlertCircle size={24} style={{ color: criticalWells > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
        </div>
        <div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textTransform: 'uppercase', fontWeight: '500' }}>
            Critical Stations
          </span>
          <span style={{ 
            fontSize: '24px', 
            fontWeight: '700', 
            fontFamily: 'var(--font-display)',
            color: criticalWells > 0 ? 'var(--danger)' : 'var(--text-primary)'
          }}>
            {criticalWells}
          </span>
        </div>
      </div>

      {/* Alerts Today */}
      <div className="glass-panel" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div style={{ 
          background: alertsToday > 0 ? 'var(--warning-glow)' : 'rgba(255,255,255,0.03)', 
          padding: '10px', 
          borderRadius: '12px' 
        }}>
          <ShieldAlert size={24} style={{ color: alertsToday > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
        </div>
        <div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textTransform: 'uppercase', fontWeight: '500' }}>
            Alerts Triggered Today
          </span>
          <span style={{ 
            fontSize: '24px', 
            fontWeight: '700', 
            fontFamily: 'var(--font-display)',
            color: alertsToday > 0 ? 'var(--warning)' : 'var(--text-primary)'
          }}>
            {alertsToday}
          </span>
        </div>
      </div>

      {/* System Avg Water Level */}
      <div className="glass-panel" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div style={{ background: 'var(--primary-glow)', padding: '10px', borderRadius: '12px' }}>
          <Droplet size={24} style={{ color: 'var(--primary)' }} />
        </div>
        <div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textTransform: 'uppercase', fontWeight: '500' }}>
            System Average Level
          </span>
          <span style={{ fontSize: '24px', fontWeight: '700', fontFamily: 'var(--font-display)', color: 'var(--primary)' }}>
            {avgLevel}m
          </span>
        </div>
      </div>
    </div>
  );
}

export default StatsCards;

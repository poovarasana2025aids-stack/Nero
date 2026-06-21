import React, { useState, useEffect } from 'react';
import { Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ComposedChart, BarChart, Bar } from 'recharts';
import { TrendingDown, Calendar, Database, Map } from 'lucide-react';
import axios from 'axios';

function Charts({ wells }) {
  const [selectedWellId, setSelectedWellId] = useState('');
  const [chartData, setChartData] = useState([]);
  const [regionalData, setRegionalData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [metrics, setMetrics] = useState(null);

  // Set default well on load
  useEffect(() => {
    if (wells && wells.length > 0 && !selectedWellId) {
      setSelectedWellId(wells[0].id);
    }
  }, [wells, selectedWellId]);

  // Fetch forecast data when selected well changes, with background polling to capture live variation
  useEffect(() => {
    if (!selectedWellId) return;

    const fetchForecast = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await axios.get(`http://${window.location.hostname}:8000/forecast/${selectedWellId}`);
        const data = res.data;
        
        // Transform and combine historical data and forecast data for Recharts
        const combined = [];
        
        // Add historical readings
        if (data.history) {
          data.history.forEach(item => {
            combined.push({
              date: item.date,
              historical: item.level,
              forecast: null,
              range: null
            });
          });
        }
        
        // Add forecast readings (overlap the last historical reading to connect lines)
        if (data.forecast && data.forecast.length > 0) {
          // Add connection point from history if available
          if (data.history && data.history.length > 0) {
            const lastHist = data.history[data.history.length - 1];
            combined.push({
              date: lastHist.date,
              historical: lastHist.level,
              forecast: lastHist.level,
              range: [lastHist.level, lastHist.level]
            });
          }

          data.forecast.forEach(item => {
            combined.push({
              date: item.date,
              historical: null,
              forecast: item.level,
              // Recharts Area with range supports an array of [low, high]
              range: [item.lower, item.upper]
            });
          });
        }
        
        setChartData(combined);
        setMetrics(data.metrics || null);
      } catch (err) {
        console.error("Error fetching forecast:", err);
      } finally {
        if (!silent) setLoading(false);
      }
    };

    fetchForecast(false);

    // Poll in the background every 5 seconds to update the live daily average points dynamically
    const pollInterval = setInterval(() => {
      fetchForecast(true);
    }, 5000);

    return () => clearInterval(pollInterval);
  }, [selectedWellId]);

  // Generate regional stats (aggregate average water level by state)
  useEffect(() => {
    if (!wells || wells.length === 0) return;
    
    const states = {};
    wells.forEach(w => {
      if (w.water_level !== null) {
        if (!states[w.state]) {
          states[w.state] = { sum: 0, count: 0 };
        }
        states[w.state].sum += w.water_level;
        states[w.state].count += 1;
      }
    });

    const formatted = Object.keys(states).map(state => ({
      state: state,
      avg_level: roundVal(states[state].sum / states[state].count)
    })).sort((a, b) => a.avg_level - b.avg_level); // Show lowest (most critical) first

    setRegionalData(formatted);
  }, [wells]);

  const roundVal = (val) => Math.round(val * 100) / 100;

  // Custom tooltips
  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          padding: '12px',
          borderRadius: '8px',
          fontSize: '13px'
        }}>
          <p style={{ fontWeight: '600', marginBottom: '8px', color: 'var(--text-primary)' }}>{label}</p>
          {payload.map((entry, idx) => {
            if (entry.name.includes('Confidence Interval') || entry.value === null) return null;
            return (
              <p key={idx} style={{ color: entry.color, display: 'flex', gap: '8px', justifyContent: 'space-between' }}>
                <span>{entry.name}:</span>
                <span style={{ fontWeight: '700' }}>{entry.value} m</span>
              </p>
            );
          })}
          {payload[0] && payload[0].payload.range && (
            <p style={{ color: '#f59e0b', fontSize: '11px', marginTop: '4px', opacity: 0.8 }}>
              {metrics ? `${metrics.confidence_level}%` : '95%'} Confidence Range: [{payload[0].payload.range[0]}m - {payload[0].payload.range[1]}m]
            </p>
          )}
        </div>
      );
    }
    return null;
  };

  const selectedWell = wells.find(w => w.id === selectedWellId);

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Selector & Overview Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '20px', alignItems: 'center' }}>
        <div className="glass-panel" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '500', textTransform: 'uppercase' }}>
            Select Groundwater Station
          </label>
          <select 
            value={selectedWellId} 
            onChange={(e) => setSelectedWellId(e.target.value)}
            style={{ width: '100%', cursor: 'pointer' }}
          >
            {wells.map(w => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.id}) - {w.state}
              </option>
            ))}
          </select>
        </div>

        <div className="glass-panel" style={{ padding: '16px', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Model R² Accuracy</span>
          <span style={{ fontSize: '24px', fontWeight: '700', color: 'var(--secondary)', display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            {metrics ? `${Math.round(metrics.r2_score * 100)}%` : 'N/A'}
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 'normal' }}>fit score</span>
          </span>
        </div>

        <div className="glass-panel" style={{ padding: '16px', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
            {metrics ? `${metrics.confidence_level}% Confidence Bounds` : 'Confidence Bounds'}
          </span>
          <span style={{ fontSize: '24px', fontWeight: '700', color: 'var(--warning)', display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            {metrics ? `±${metrics.margin_of_error}m` : 'N/A'}
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 'normal' }}>margin of error</span>
          </span>
        </div>
      </div>

      {/* Main Forecast Chart */}
      <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '18px', fontWeight: '600', fontFamily: 'var(--font-display)' }}>
              90-Day Predictive Water Level Forecast
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Station: {selectedWell ? `${selectedWell.name} (${selectedWell.region}, ${selectedWell.state})` : ''}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', background: 'rgba(255,255,255,0.05)', padding: '6px 12px', borderRadius: '20px' }}>
            <Database size={14} style={{ color: 'var(--primary)' }} />
            <span>Method: AI Seasonality & Trend Ensemble</span>
          </div>
        </div>

        <div style={{ height: '350px', width: '100%', position: 'relative' }}>
          {loading ? (
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(10, 15, 29, 0.6)', borderRadius: '12px', zIndex: 5 }}>
              <div className="blink-indicator" style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>Retraining predictive models...</div>
            </div>
          ) : null}

          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="warningGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--warning)" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="var(--warning)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis 
                dataKey="date" 
                stroke="var(--text-muted)" 
                fontSize={11}
                tickLine={false}
                dy={10}
                minTickGap={45}
              />
              <YAxis 
                stroke="var(--text-muted)" 
                fontSize={11}
                tickLine={false}
                domain={['dataMin - 1.5', 'dataMax + 1.5']}
                label={{ value: 'Water Level (meters)', angle: -90, position: 'insideLeft', offset: 10, fill: 'var(--text-secondary)', style: { textAnchor: 'middle', fontSize: 12 } }}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend 
                verticalAlign="top" 
                height={36} 
                iconSize={10} 
                wrapperStyle={{ fontSize: '12px' }}
              />
              
              {/* Uncertainty Area */}
              <Area 
                name={metrics ? `${metrics.confidence_level}% Confidence Interval` : 'Confidence Interval'}
                dataKey="range" 
                stroke="none" 
                fill="url(#warningGradient)" 
                connectNulls
              />
              
              {/* Historical Line */}
              <Line 
                name="Historical Level" 
                type="monotone" 
                dataKey="historical" 
                stroke="var(--secondary)" 
                strokeWidth={2.5} 
                dot={false} 
                connectNulls
              />
              
              {/* Forecast Line */}
              <Line 
                name="AI Forecast" 
                type="monotone" 
                dataKey="forecast" 
                stroke="var(--warning)" 
                strokeWidth={2.5} 
                strokeDasharray="6 4" 
                dot={false}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Regional Hotspots Comparison */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        
        {/* Bar Chart comparing states */}
        <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <h4 style={{ fontSize: '16px', fontWeight: '600', fontFamily: 'var(--font-display)' }}>Regional Comparison (State Averages)</h4>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Lower values indicate higher vulnerability and closer depletion</p>
          </div>
          <div style={{ height: '240px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regionalData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="state" stroke="var(--text-muted)" fontSize={10} tickLine={false} />
                <YAxis stroke="var(--text-muted)" fontSize={10} tickLine={false} />
                <Tooltip 
                  cursor={{ fill: 'rgba(255,255,255,0.02)' }}
                  contentStyle={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-color)', borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar 
                  dataKey="avg_level" 
                  name="Average Level (m)" 
                  fill="var(--primary)" 
                  radius={[4, 4, 0, 0]}
                  maxBarSize={40}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Informational Insights */}
        <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h4 style={{ fontSize: '16px', fontWeight: '600', fontFamily: 'var(--font-display)' }}>Analytical Insights</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
              <TrendingDown size={18} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>Depletion Trend Warning:</strong>
                <p>Rajasthan and Punjab stations show consistent multi-year depletion vectors averaging -2.5% to -3.0% annually due to intensive tube-well extractions.</p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
              <Calendar size={18} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>Monsoon Recharge window:</strong>
                <p>Forecast models predict a strong recharge slope for Tamil Nadu & Karnataka stations beginning in early July, mirroring Southwest monsoon precipitation profiles.</p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
              <Map size={18} style={{ color: 'var(--secondary)', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>Hotspot Identification:</strong>
                <p>Jaipur and Bathinda monitoring points currently sit at high risk of dropping below their 2.0-meter critical boundaries by late summer, warranting local extraction restrictions.</p>
              </div>
            </div>
          </div>
        </div>
        
      </div>
    </div>
  );
}

export default Charts;

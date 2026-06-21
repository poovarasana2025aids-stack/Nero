import React, { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Popup, LayersControl, Polygon, useMap } from 'react-leaflet';
import { LineChart, Line, YAxis, ResponsiveContainer } from 'recharts';
import { Radio, MapPin } from 'lucide-react';
import axios from 'axios';
import L from 'leaflet';

// Coordinate boundaries for regional overlays in India
const NORTH_DEPLETION_ZONE = [
  [28.0, 73.0], // Jodhpur
  [31.5, 74.5], // Punjab
  [29.5, 77.5], // Haryana / Delhi
  [26.5, 76.5]  // Jaipur
];

const SOUTH_RAINFALL_ZONE = [
  [9.0, 77.0],
  [13.0, 75.0],
  [13.0, 80.0],
  [9.0, 79.0]
];

// Helper to map status to color
const getMarkerColor = (status) => {
  switch (status) {
    case 'critical': return '#ef4444'; // Red
    case 'warning': return '#f59e0b';  // Orange/Yellow
    case 'safe':
    default:
      return '#10b981'; // Green
  }
};

// Child component to manage raw Leaflet canvas markers (highly optimized, bypassing React diffing)
function MapMarkers({ wells, selectedWell, handleWellClick, markersRef }) {
  const map = useMap();
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!wells || wells.length === 0 || initializedRef.current) return;
    
    initializedRef.current = true;
    console.log(`[Leaflet] Initializing ${wells.length} raw canvas markers...`);
    const layerGroup = L.layerGroup();
    
    wells.forEach(well => {
      const color = getMarkerColor(well.status);
      
      const marker = L.circleMarker([well.lat, well.lon], {
        radius: selectedWell?.id === well.id ? 10 : 7,
        fillColor: color,
        color: "#ffffff",
        weight: 1.5,
        opacity: 0.8,
        fillOpacity: 0.85
      });
      
      marker.on('click', () => {
        handleWellClick(well);
      });
      
      layerGroup.addLayer(marker);
      markersRef.current[well.id] = marker;
    });
    
    layerGroup.addTo(map);
    
    return () => {
      console.log("[Leaflet] Cleaning up markers layer group...");
      layerGroup.clearLayers();
      map.removeLayer(layerGroup);
      markersRef.current = {};
      initializedRef.current = false;
    };
  }, [wells, map, handleWellClick, markersRef]);

  // Adjust marker radius for selection changes
  useEffect(() => {
    Object.keys(markersRef.current).forEach(id => {
      const marker = markersRef.current[id];
      if (marker) {
        marker.setRadius(selectedWell?.id === id ? 10 : 7);
      }
    });
  }, [selectedWell, markersRef]);

  return null;
}

function MapView({ wells, setWells, onLiveReading }) {
  const [selectedWell, setSelectedWell] = useState(null);
  const [recentReadings, setRecentReadings] = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [liveRecords, setLiveRecords] = useState([]);
  const [wsStatus, setWsStatus] = useState('connecting');
  
  const wsRef = useRef(null);
  const selectedWellRef = useRef(selectedWell);
  const markersRef = useRef({});
  const thresholdsRef = useRef({});
  const updatesBufferRef = useRef({});

  // Synchronize selected well ref for WebSocket callback access
  useEffect(() => {
    selectedWellRef.current = selectedWell;
  }, [selectedWell]);

  // Sync thresholds cache
  useEffect(() => {
    if (wells) {
      wells.forEach(w => {
        thresholdsRef.current[w.id] = { warning: w.warning, critical: w.critical };
      });
    }
  }, [wells]);

  // Throttled parent wells state updates (runs every 3 seconds in the background)
  useEffect(() => {
    const interval = setInterval(() => {
      const updates = Object.values(updatesBufferRef.current);
      if (updates.length === 0) return;
      
      // Clear buffer
      updatesBufferRef.current = {};
      
      setWells((prevWells) => {
        const updatesMap = new Map(updates.map((r) => [r.well_id, r]));
        return prevWells.map((w) => {
          const update = updatesMap.get(w.id);
          if (update) {
            const warning = w.warning || 8.0;
            const critical = w.critical || 10.0;
            let status = 'safe';
            if (update.water_level >= critical) status = 'critical';
            else if (update.water_level >= warning) status = 'warning';
            
            return {
              ...w,
              water_level: update.water_level,
              last_reading_time: update.timestamp,
              status: status
            };
          }
          return w;
        });
      });
    }, 3000);
    
    return () => clearInterval(interval);
  }, [setWells]);

  // WebSocket Live Stream Connection
  useEffect(() => {
    let active = true;
    let reconnectTimeout = null;

    const connectWS = () => {
      if (!active) return;
      
      const wsUrl = `ws://${window.location.hostname}:8000/ws/live`;
      console.log(`[WS] Connecting to ${wsUrl}`);
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!active) {
          socket.close();
          return;
        }
        console.log('[WS] Connected to live groundwater telemetry stream.');
        setWsStatus('connected');
      };

      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const rawData = JSON.parse(event.data);
          const readings = Array.isArray(rawData) ? rawData : [rawData];
          
          if (readings.length === 0) return;
          
          // Prepend to live scrolling feed (local view updates immediately)
          setLiveRecords((prev) => {
            const updated = [...readings, ...prev];
            return updated.slice(0, 15);
          });

          // Update Leaflet marker styles directly on map canvas in real-time
          readings.forEach((update) => {
            const marker = markersRef.current[update.well_id];
            if (marker) {
              const warning = thresholdsRef.current[update.well_id]?.warning || 8.0;
              const critical = thresholdsRef.current[update.well_id]?.critical || 10.0;
              let status = 'safe';
              if (update.water_level >= critical) status = 'critical';
              else if (update.water_level >= warning) status = 'warning';
              
              marker.setStyle({
                fillColor: getMarkerColor(status)
              });
            }
            
            // Queue parent batch update
            updatesBufferRef.current[update.well_id] = update;
          });

          // Check selected well for dynamic popups
          readings.forEach((data) => {
            if (onLiveReading) {
              onLiveReading(data);
            }

            const currentSelected = selectedWellRef.current;
            if (currentSelected && currentSelected.id === data.well_id) {
              setSelectedWell((prev) => {
                if (!prev) return null;
                const warning = prev.warning || 8.0;
                const critical = prev.critical || 10.0;
                let status = 'safe';
                if (data.water_level >= critical) status = 'critical';
                else if (data.water_level >= warning) status = 'warning';
                
                return {
                  ...prev,
                  water_level: data.water_level,
                  last_reading_time: data.timestamp,
                  status: status
                };
              });
              
              setRecentReadings((prev) => {
                const updated = [...prev, { timestamp: data.timestamp, water_level: data.water_level }];
                return updated.slice(-10);
              });
            }
          });
        } catch (err) {
          console.error('[WS] Error processing telemetry packet:', err);
        }
      };

      socket.onerror = (err) => {
        console.error('[WS] Socket error:', err);
        setWsStatus('error');
      };

      socket.onclose = () => {
        if (!active) return;
        console.log('[WS] Connection closed. Retrying in 5 seconds...');
        setWsStatus('disconnected');
        reconnectTimeout = setTimeout(connectWS, 5000);
      };
    };

    connectWS();

    return () => {
      active = false;
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [onLiveReading]);

  // Load detailed well info and historical trend when popup is opened
  const handleWellClick = async (well) => {
    setSelectedWell(well);
    setLoadingDetails(true);
    setRecentReadings([]);
    try {
      const res = await axios.get(`http://${window.location.hostname}:8000/wells/${well.id}`);
      const history = res.data.recent_readings || [];
      setRecentReadings(history.slice(-8));
    } catch (err) {
      console.error('Failed to load well history:', err);
    } finally {
      setLoadingDetails(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 160px)' }}>
      {/* Top Banner Status */}
      <div style={{
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'space-between',
        padding: '12px 24px',
        background: 'rgba(17, 24, 39, 0.4)',
        borderBottom: '1px solid var(--border-color)',
        fontSize: '13px',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Radio size={16} className={wsStatus === 'connected' ? 'blink-indicator' : ''} style={{ color: wsStatus === 'connected' ? '#10b981' : '#ef4444' }} />
          <span>Stream Status: </span>
          <span style={{ 
            fontWeight: '600', 
            textTransform: 'uppercase',
            color: wsStatus === 'connected' ? '#10b981' : '#f59e0b'
          }}>
            {wsStatus === 'connected' ? 'Live Telemetry Active' : 'Connecting to MQTT...'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '16px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: '#10b981' }}></span> Safe (&lt;8m)
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: '#f59e0b' }}></span> Warning (8m-10m)
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444' }}></span> Critical (&gt;=10m)
          </span>
        </div>
      </div>

      {/* Main Map + Sidebar Panel */}
      <div style={{ display: 'flex', flexGrow: 1, overflow: 'hidden', padding: '16px', gap: '16px', height: '100%' }}>
        {/* Map View Area */}
        <div style={{ flexGrow: 1, position: 'relative', height: '100%' }}>
          <MapContainer 
            preferCanvas={true}
            center={[22.5, 78.9629]} // Centered on India
            zoom={5} 
            scrollWheelZoom={true}
            style={{ height: '100%', width: '100%', borderRadius: '12px' }}
          >
            {/* Cyberpunk Map Tiles */}
            <TileLayer
              attribution='&copy; <a href="https://carto.com/">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            />

            <LayersControl position="topright">
              {/* Standard Well Marker Layer */}
              <LayersControl.Overlay checked name="Groundwater Wells (Live)">
                <MapMarkers 
                  wells={wells} 
                  selectedWell={selectedWell} 
                  handleWellClick={handleWellClick}
                  markersRef={markersRef}
                />
              </LayersControl.Overlay>

              {/* Regional Overlays representing GIS analytic overlays */}
              <LayersControl.Overlay name="Critical Depletion Zones">
                <Polygon 
                  positions={NORTH_DEPLETION_ZONE} 
                  pathOptions={{ 
                    color: '#ef4444', 
                    fillColor: '#ef4444', 
                    fillOpacity: 0.25,
                    weight: 2,
                    dashArray: '5, 5'
                  }}
                >
                  <Popup>
                    <div style={{ fontFamily: 'var(--font-body)', fontSize: '12px' }}>
                      <h5 style={{ margin: '0 0 4px 0', color: '#ef4444', fontWeight: '600' }}>North-Western Depletion Zone</h5>
                      <p style={{ margin: 0 }}>Severe groundwater overdraft due to intensive agricultural pumping. Monitored continuously.</p>
                    </div>
                  </Popup>
                </Polygon>
              </LayersControl.Overlay>

              <LayersControl.Overlay name="Active Monsoon Recharge Zones">
                <Polygon 
                  positions={SOUTH_RAINFALL_ZONE} 
                  pathOptions={{ 
                    color: '#10b981', 
                    fillColor: '#10b981', 
                    fillOpacity: 0.2,
                    weight: 1.5
                  }}
                >
                  <Popup>
                    <div style={{ fontFamily: 'var(--font-body)', fontSize: '12px' }}>
                      <h5 style={{ margin: '0 0 4px 0', color: '#10b981', fontWeight: '600' }}>Southern Monsoon Recharge Area</h5>
                      <p style={{ margin: 0 }}>High infiltration zone showing swift aquifer recharge during monsoon cycles.</p>
                    </div>
                  </Popup>
                </Polygon>
              </LayersControl.Overlay>
            </LayersControl>

            {/* Single Popup container in DOM (highly efficient, bypasses 5600 items creation) */}
            {selectedWell && (
              <Popup 
                position={[selectedWell.lat, selectedWell.lon]} 
                onClose={() => setSelectedWell(null)}
              >
                <div style={{ minWidth: '220px', fontFamily: 'var(--font-body)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <MapPin size={16} style={{ color: getMarkerColor(selectedWell.status) }} />
                    <h4 style={{ margin: 0, fontSize: '15px', fontWeight: '600' }}>{selectedWell.name}</h4>
                  </div>
                  <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                    ID: <span style={{ fontFamily: 'monospace' }}>{selectedWell.id}</span> | {selectedWell.region}, {selectedWell.state}
                  </p>
                  
                  <div style={{ 
                    background: 'rgba(255,255,255,0.05)', 
                    padding: '10px', 
                    borderRadius: '8px', 
                    marginBottom: '10px',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '6px',
                    alignItems: 'center'
                  }}>
                    <div>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>Water Level</span>
                      <span style={{ fontSize: '16px', fontWeight: '700', color: getMarkerColor(selectedWell.status) }}>
                        {selectedWell.water_level !== null ? `${selectedWell.water_level}m` : 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>Status</span>
                      <span style={{ 
                        fontSize: '11px', 
                        fontWeight: '600', 
                        color: getMarkerColor(selectedWell.status),
                        textTransform: 'uppercase'
                      }}>
                        {selectedWell.status}
                      </span>
                    </div>
                  </div>

                  {/* Recent Trend Sparkline */}
                  <div style={{ marginTop: '8px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px', fontWeight: '500' }}>
                      Recent 7-Day Trend
                    </span>
                    {loadingDetails ? (
                      <div style={{ height: '50px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', color: 'var(--text-muted)' }}>
                        Loading trend...
                      </div>
                    ) : recentReadings.length > 1 ? (
                      <div style={{ height: '50px', background: 'rgba(0,0,0,0.2)', borderRadius: '4px', padding: '4px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={recentReadings}>
                            <YAxis hide domain={['dataMin - 0.5', 'dataMax + 0.5']} />
                            <Line 
                              type="monotone" 
                              dataKey="water_level" 
                              stroke={getMarkerColor(selectedWell.status)} 
                              strokeWidth={2} 
                              dot={{ r: 2, fill: '#ffffff' }} 
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div style={{ height: '50px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', color: 'var(--text-muted)' }}>
                        No trend data
                      </div>
                    )}
                  </div>

                  <div style={{ fontSize: '9px', color: 'var(--text-muted)', marginTop: '8px', textAlign: 'right' }}>
                    Last update: {selectedWell.last_reading_time ? selectedWell.last_reading_time.split(' ')[1] : 'N/A'}
                  </div>
                </div>
              </Popup>
            )}
          </MapContainer>
        </div>

        {/* Live scrolling records feed panel */}
        <div className="glass-panel" style={{ 
          width: '320px', 
          height: '100%',
          padding: '16px', 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '12px',
          background: 'var(--bg-secondary)',
          borderRadius: '12px',
          flexShrink: 0,
          border: '1px solid var(--border-color)',
          overflow: 'hidden'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justify_content: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Radio size={16} className="blink-indicator" style={{ color: 'var(--primary)' }} />
              <h4 style={{ fontSize: '14px', fontWeight: '700', fontFamily: 'var(--font-display)', margin: 0 }}>Live Telemetry Feed</h4>
            </div>
            <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase', background: 'rgba(255,255,255,0.04)', padding: '2px 6px', borderRadius: '4px' }}>
              Live Records
            </span>
          </div>

          <div style={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '2px' }}>
            {liveRecords.length > 0 ? (
              liveRecords.map((rec, idx) => {
                const getLevelColor = (val) => {
                  if (val >= 10.0) return '#ef4444'; // critical
                  if (val >= 8.0) return '#f59e0b'; // warning
                  return '#10b981'; // safe
                };
                return (
                  <div key={idx} style={{
                    padding: '10px 12px',
                    background: 'rgba(255, 255, 255, 0.02)',
                    borderLeft: `3px solid ${getLevelColor(rec.water_level)}`,
                    borderRadius: '6px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    fontSize: '12px',
                    animation: idx === 0 ? 'blink 0.5s ease-out 1' : 'none'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '600' }}>
                      <span style={{ color: 'var(--text-primary)' }}>{rec.name}</span>
                      <span style={{ color: getLevelColor(rec.water_level), fontFamily: 'monospace' }}>{rec.water_level}m</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)' }}>
                      <span>ID: {rec.well_id} | {rec.region}</span>
                      <span>{rec.timestamp ? rec.timestamp.split(' ')[1] : ''}</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px', textAlign: 'center', gap: '8px' }}>
                <span className="blink-indicator">Waiting for live DWLR stream...</span>
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}

export default MapView;

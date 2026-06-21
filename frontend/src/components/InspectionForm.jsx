import React, { useState, useEffect } from 'react';
import { MapPin, Camera, Clipboard, Send, CheckCircle2, CloudOff, RefreshCw, Layers } from 'lucide-react';
import axios from 'axios';

function InspectionForm({ wells }) {
  const [wellId, setWellId] = useState('');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
  
  // Offline cache states
  const [offlineQueue, setOfflineQueue] = useState([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [inspectionsList, setInspectionsList] = useState([]);

  // Load offline queue and previous inspections on mount
  useEffect(() => {
    const queue = JSON.parse(localStorage.getItem('aquamind_offline_inspections') || '[]');
    setOfflineQueue(queue);
    
    fetchServerInspections();

    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (wells && wells.length > 0) {
      setWellId(wells[0].id);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [wells]);

  const fetchServerInspections = async () => {
    try {
      const res = await axios.get(`http://${window.location.hostname}:8000/inspections`);
      setInspectionsList(res.data);
    } catch (err) {
      console.error("Failed to load inspections log from server:", err);
    }
  };

  // Attempt to sync offline reports
  const syncOfflineQueue = async () => {
    const queue = JSON.parse(localStorage.getItem('aquamind_offline_inspections') || '[]');
    if (queue.length === 0) return;

    console.log(`[Offline Sync] Attempting to sync ${queue.length} offline reports...`);
    let successfulSyncs = 0;
    const remainingQueue = [];

    for (const report of queue) {
      try {
        await axios.post(`http://${window.location.hostname}:8000/inspections`, {
          well_id: report.well_id,
          notes: report.notes,
          photo_url: report.photo_url,
          latitude: report.latitude,
          longitude: report.longitude
        });
        successfulSyncs++;
      } catch (err) {
        console.error("Sync failed for record, keeping in queue:", err);
        remainingQueue.push(report);
      }
    }

    localStorage.setItem('aquamind_offline_inspections', JSON.stringify(remainingQueue));
    setOfflineQueue(remainingQueue);
    
    if (successfulSyncs > 0) {
      setStatusMessage({
        type: 'success',
        text: `Network recovered! Synced ${successfulSyncs} offline reports to database.`
      });
      fetchServerInspections();
    }
  };

  // GPS geolocation and nearest well lookup
  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      setStatusMessage({ type: 'error', text: 'Geolocation is not supported by your browser.' });
      return;
    }

    setGpsLoading(true);
    setStatusMessage({ type: '', text: '' });
    
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const uLat = position.coords.latitude;
        const uLon = position.coords.longitude;
        setLat(uLat.toFixed(6));
        setLon(uLon.toFixed(6));
        setGpsLoading(false);

        // Find nearest well based on distance
        if (wells && wells.length > 0) {
          let nearest = wells[0];
          let minDistance = Infinity;
          
          wells.forEach(w => {
            // Simple Euclidean distance for local approximation
            const dist = Math.sqrt(Math.pow(w.lat - uLat, 2) + Math.pow(w.lon - uLon, 2));
            if (dist < minDistance) {
              minDistance = dist;
              nearest = w;
            }
          });
          
          // Auto-select nearest well if it's within a reasonable threshold (e.g. 5 degrees)
          if (minDistance < 5) {
            setWellId(nearest.id);
            setStatusMessage({ 
              type: 'info', 
              text: `GPS coordinates resolved. Auto-matched nearest station: ${nearest.name} (${nearest.id}).` 
            });
          }
        }
      },
      (error) => {
        console.error(error);
        setGpsLoading(false);
        setStatusMessage({ type: 'error', text: 'Could not retrieve GPS coordinates. Please select manually.' });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Convert uploaded image to base64 for offline storage
  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setPhoto(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  // Form submit handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage({ type: '', text: '' });

    const reportData = {
      well_id: wellId,
      notes: notes,
      photo_url: photoPreview, // Holds base64 string
      latitude: lat ? parseFloat(lat) : null,
      longitude: lon ? parseFloat(lon) : null
    };

    // Check online status
    if (!navigator.onLine) {
      // Offline queue save
      const currentQueue = JSON.parse(localStorage.getItem('aquamind_offline_inspections') || '[]');
      currentQueue.push(reportData);
      localStorage.setItem('aquamind_offline_inspections', JSON.stringify(currentQueue));
      
      setOfflineQueue(currentQueue);
      setStatusMessage({
        type: 'offline',
        text: 'Device is offline. Report cached in local storage. It will sync automatically when network returns.'
      });
      
      // Clear inputs
      setNotes('');
      setPhoto(null);
      setPhotoPreview(null);
      setLat('');
      setLon('');
      setSubmitting(false);
      return;
    }

    try {
      // Send directly to server
      const res = await axios.post(`http://${window.location.hostname}:8000/inspections`, reportData);
      setStatusMessage({
        type: 'success',
        text: `Inspection submitted successfully to server at ${res.data.timestamp}!`
      });
      
      setNotes('');
      setPhoto(null);
      setPhotoPreview(null);
      setLat('');
      setLon('');
      fetchServerInspections();
    } catch (err) {
      console.error(err);
      // Fallback: If server is down but browser is technically "online", cache it anyway!
      const currentQueue = JSON.parse(localStorage.getItem('aquamind_offline_inspections') || '[]');
      currentQueue.push(reportData);
      localStorage.setItem('aquamind_offline_inspections', JSON.stringify(currentQueue));
      
      setOfflineQueue(currentQueue);
      setStatusMessage({
        type: 'offline',
        text: 'Server unreachable. Report saved locally and queued for synchronization.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ padding: '24px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
      
      {/* Left Pane - Responsive Mobile Form Mockup */}
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div className="glass-panel" style={{ 
          width: '100%', 
          maxWidth: '380px', 
          borderRadius: '32px', 
          border: '6px solid #1f2937', 
          padding: '24px',
          background: 'var(--bg-secondary)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          {/* Mobile Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
            <div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 'bold' }}>Nero Field App</span>
              <h3 style={{ fontSize: '15px', fontWeight: '700', fontFamily: 'var(--font-display)' }}>Inspection Form</h3>
            </div>
            
            {/* Status pill */}
            <span style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '4px', 
              fontSize: '10px',
              padding: '2px 8px',
              borderRadius: '20px',
              fontWeight: '600',
              background: isOnline ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
              color: isOnline ? '#10b981' : '#ef4444',
              border: isOnline ? '1px solid rgba(16,185,129,0.2)' : '1px solid rgba(239,68,68,0.2)'
            }}>
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            
            {/* Well Selection */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Monitoring Station</label>
              <select 
                value={wellId} 
                onChange={(e) => setWellId(e.target.value)}
                style={{ fontSize: '13px', padding: '10px' }}
              >
                {wells.map(w => (
                  <option key={w.id} value={w.id}>{w.name} ({w.id})</option>
                ))}
              </select>
            </div>

            {/* GPS Tracking */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Geo-Tag Coordinates</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input 
                  type="text" 
                  placeholder="Lat (e.g. 26.912)" 
                  value={lat} 
                  onChange={(e) => setLat(e.target.value)}
                  style={{ fontSize: '12px', padding: '8px' }}
                />
                <input 
                  type="text" 
                  placeholder="Lon (e.g. 75.787)" 
                  value={lon} 
                  onChange={(e) => setLon(e.target.value)}
                  style={{ fontSize: '12px', padding: '8px' }}
                />
              </div>
              <button 
                type="button" 
                onClick={handleGetLocation}
                disabled={gpsLoading}
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  gap: '6px', 
                  background: 'rgba(59, 130, 246, 0.1)', 
                  border: '1px solid rgba(59, 130, 246, 0.2)',
                  color: 'var(--secondary)',
                  padding: '8px',
                  borderRadius: '6px',
                  fontSize: '11px',
                  marginTop: '4px'
                }}
              >
                <MapPin size={14} /> {gpsLoading ? 'Acquiring GPS...' : 'Auto-Resolve Coordinates'}
              </button>
            </div>

            {/* Photo Attachment */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Attach Evidence Photo</label>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <label style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px dotted var(--border-color)',
                  padding: '10px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  flexGrow: 1,
                  justifyContent: 'center'
                }}>
                  <Camera size={16} style={{ color: 'var(--text-secondary)' }} />
                  <span>Choose Photo</span>
                  <input 
                    type="file" 
                    accept="image/*" 
                    onChange={handlePhotoChange} 
                    style={{ display: 'none' }} 
                  />
                </label>
                {photoPreview && (
                  <img 
                    src={photoPreview} 
                    alt="Preview" 
                    style={{ width: '40px', height: '40px', borderRadius: '6px', objectFit: 'cover', border: '1px solid var(--border-color)' }} 
                  />
                )}
              </div>
            </div>

            {/* Notes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Condition Notes</label>
              <textarea 
                rows="3" 
                placeholder="Log physical structures, leaks, pumps, or local water conditions..." 
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                required
                style={{ fontSize: '12px', padding: '8px', resize: 'none' }}
              />
            </div>

            {/* Form Messages */}
            {statusMessage.text && (
              <div style={{
                padding: '8px 12px',
                borderRadius: '6px',
                fontSize: '11px',
                lineHeight: '1.4',
                color: statusMessage.type === 'success' ? '#10b981' : (statusMessage.type === 'info' ? '#3b82f6' : '#ef4444'),
                background: statusMessage.type === 'success' ? 'rgba(16,185,129,0.1)' : (statusMessage.type === 'info' ? 'rgba(59,130,246,0.1)' : 'rgba(239,68,68,0.1)'),
                border: statusMessage.type === 'success' ? '1px solid rgba(16,185,129,0.2)' : (statusMessage.type === 'info' ? '1px solid rgba(59,130,246,0.2)' : '1px solid rgba(239,68,68,0.2)'),
              }}>
                {statusMessage.text}
              </div>
            )}

            {/* Submit */}
            <button 
              type="submit" 
              disabled={submitting}
              style={{
                background: 'var(--primary)',
                border: 'none',
                borderRadius: '8px',
                color: '#000000',
                padding: '10px',
                fontSize: '13px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                marginTop: '6px',
                opacity: submitting ? 0.7 : 1
              }}
            >
              <Send size={14} /> {submitting ? 'Submitting...' : 'Upload Inspection'}
            </button>
          </form>
        </div>
      </div>

      {/* Right Pane - Inspection Logs & Sync Dashboard */}
      <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        
        {/* Offline Sync Card */}
        {offlineQueue.length > 0 && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.05)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            borderRadius: '12px',
            padding: '16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#ef4444', fontWeight: '600', fontSize: '13px' }}>
                <CloudOff size={16} />
                <span>{offlineQueue.length} Pending Local Logs</span>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                Logs queued while system was offline.
              </p>
            </div>
            <button 
              onClick={syncOfflineQueue}
              disabled={!isOnline}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: isOnline ? 'var(--primary)' : 'rgba(255,255,255,0.05)',
                border: 'none',
                color: isOnline ? '#000' : 'var(--text-muted)',
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: '600',
                cursor: isOnline ? 'pointer' : 'not-allowed'
              }}
            >
              <RefreshCw size={12} /> Sync Queue
            </button>
          </div>
        )}

        {/* History log */}
        <div>
          <h4 style={{ fontSize: '15px', fontWeight: '600', fontFamily: 'var(--font-display)', marginBottom: '12px' }}>
            Completed Field Inspections
          </h4>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '380px', overflowY: 'auto', paddingRight: '4px' }}>
            {inspectionsList.length > 0 ? (
              inspectionsList.map((insp) => (
                <div key={insp.id} style={{ 
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '10px',
                  padding: '12px',
                  display: 'flex',
                  gap: '12px'
                }}>
                  {/* Photo */}
                  <img 
                    src={insp.photo_url || "/dwlr_well_station.png"} 
                    alt="Well Evidence" 
                    onError={(e) => { 
                      e.target.src = "/dwlr_well_station.png"; 
                    }}
                    style={{ width: '60px', height: '60px', borderRadius: '6px', objectFit: 'cover', border: '1px solid var(--border-color)', flexShrink: 0 }}
                  />
                  {/* Content */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flexGrow: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>{insp.well_name}</span>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{insp.timestamp.split(' ')[0]}</span>
                    </div>
                    <span style={{ fontSize: '10px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                      ID: {insp.well_id} | GPS: {insp.latitude ? `${insp.latitude.toFixed(3)}, ${insp.longitude.toFixed(3)}` : 'No Tag'}
                    </span>
                    <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', fontStyle: 'italic', lineBreak: 'anywhere' }}>
                      &ldquo;{insp.notes}&rdquo;
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)', fontSize: '12px' }}>
                No inspection logs uploaded yet.
              </div>
            )}
          </div>
        </div>

      </div>

    </div>
  );
}

export default InspectionForm;

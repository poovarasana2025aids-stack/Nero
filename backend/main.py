from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3
import os
import json
import asyncio
from typing import List, Dict, Set
from datetime import datetime, timedelta
from collections import deque
import queue
import threading
import time
import random
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
import paho.mqtt.client as mqtt

# -------------------------------------------------------------
# GLOBAL CONSTANTS & DATABASES
# -------------------------------------------------------------
DB_PATH = os.path.join(os.path.dirname(__file__), "aquamind.db")

# Twilio & SendGrid Notification Configs
TWILIO_SID = os.getenv("TWILIO_ACCOUNT_SID")
TWILIO_TOKEN = os.getenv("TWILIO_AUTH_TOKEN")
TWILIO_FROM = os.getenv("TWILIO_PHONE_NUMBER")
TWILIO_TO = os.getenv("TWILIO_TO_PHONE_NUMBER")
SENDGRID_KEY = os.getenv("SENDGRID_API_KEY")
SENDGRID_FROM = os.getenv("SENDGRID_FROM_EMAIL")
SENDGRID_TO = os.getenv("SENDGRID_TO_EMAIL")

# -------------------------------------------------------------
# DATABASE INITIALIZATION & SCHEMA
# -------------------------------------------------------------
def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Create wells table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS wells (
        id TEXT PRIMARY KEY,
        name TEXT,
        lat REAL,
        lon REAL,
        region TEXT,
        state TEXT
    )
    """)
    
    # Create readings table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS readings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        well_id TEXT,
        timestamp TEXT,
        water_level REAL,
        FOREIGN KEY (well_id) REFERENCES wells(id)
    )
    """)
    
    # Create alerts table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        well_id TEXT,
        type TEXT,
        message TEXT,
        fired_at TEXT,
        status TEXT,
        FOREIGN KEY (well_id) REFERENCES wells(id)
    )
    """)
    
    # Create thresholds table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS thresholds (
        well_id TEXT PRIMARY KEY,
        warning REAL,
        critical REAL,
        FOREIGN KEY (well_id) REFERENCES wells(id)
    )
    """)
    
    # Create inspections table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS inspections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        well_id TEXT,
        timestamp TEXT,
        notes TEXT,
        photo_url TEXT,
        latitude REAL,
        longitude REAL,
        FOREIGN KEY (well_id) REFERENCES wells(id)
    )
    """)
    
    # Create performance indexes
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_readings_well_id_timestamp ON readings (well_id, timestamp DESC)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_alerts_fired_at ON alerts (fired_at DESC)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_alerts_well_id ON alerts (well_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_alerts_well_id_fired_at ON alerts (well_id, fired_at DESC)")
    
    conn.commit()
    conn.close()
    seed_default_wells()

def seed_default_wells():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    cursor.execute("SELECT COUNT(*) FROM wells")
    count = cursor.fetchone()[0]
    if count > 0:
        conn.close()
        return
        
    wells_data = [
        ("RJ-01", "Jaipur Central Well", 26.9124, 75.7873, "Jaipur", "Rajasthan"),
        ("RJ-02", "Jodhpur Desert Aquifer", 26.2389, 73.0243, "Jodhpur", "Rajasthan"),
        ("RJ-03", "Bikaner Deep Well", 28.0194, 73.3114, "Bikaner", "Rajasthan"),
        ("RJ-04", "Udaipur Lakes Well", 24.5854, 73.7125, "Udaipur", "Rajasthan"),
        ("RJ-05", "Kota Industrial Aquifer", 25.2138, 75.8648, "Kota", "Rajasthan"),
        ("RJ-06", "Ajmer Ridge Monitoring", 26.4499, 74.6399, "Ajmer", "Rajasthan"),
        ("RJ-07", "Alwar Rural Well", 27.5530, 76.6346, "Alwar", "Rajasthan"),
        ("RJ-08", "Jaisalmer Arid Zone", 26.9157, 70.9083, "Jaisalmer", "Rajasthan"),
        ("PB-01", "Ludhiana Farm Well", 30.9010, 75.8573, "Ludhiana", "Punjab"),
        ("PB-02", "Amritsar Golden Zone", 31.6340, 74.8723, "Amritsar", "Punjab"),
        ("PB-03", "Jalandhar Tube Well", 31.3260, 75.5762, "Jalandhar", "Punjab"),
        ("PB-04", "Bathinda Thermal Zone", 30.2110, 74.9454, "Bathinda", "Punjab"),
        ("PB-05", "Patiala Canal Feed", 30.3398, 76.3869, "Patiala", "Punjab"),
        ("TN-01", "Chennai South Coastal", 12.9716, 80.2470, "Chennai", "Tamil Nadu"),
        ("TN-02", "Coimbatore Hard Rock", 11.0168, 76.9558, "Coimbatore", "Tamil Nadu"),
        ("TN-03", "Madurai Temple Area", 9.9252, 78.1198, "Madurai", "Tamil Nadu"),
        ("TN-04", "Trichy Cauvery Basin", 10.7905, 78.7047, "Tiruchirappalli", "Tamil Nadu"),
        ("TN-05", "Salem Mining Region", 11.6643, 78.1460, "Salem", "Tamil Nadu"),
        ("TN-06", "Vellore Palar Basin", 12.9165, 79.1325, "Vellore", "Tamil Nadu"),
        ("TN-07", "Tirunelveli Thamirabarani", 8.7139, 77.7567, "Tirunelveli", "Tamil Nadu"),
        ("MH-01", "Pune Deccan Aquifer", 18.5204, 73.8567, "Pune", "Maharashtra"),
        ("MH-02", "Nagpur Orange Belt", 21.1458, 79.0882, "Nagpur", "Maharashtra"),
        ("MH-03", "Nashik Vineyard Well", 19.9975, 73.7898, "Nashik", "Maharashtra"),
        ("MH-04", "Aurangabad Drought Zone", 19.8762, 75.3433, "Aurangabad", "Maharashtra"),
        ("MH-05", "Mumbai Coastal Fringe", 19.0760, 72.8777, "Mumbai", "Maharashtra"),
        ("MH-06", "Amravati Vidarbha Well", 20.9320, 77.7523, "Amravati", "Maharashtra"),
        ("GJ-01", "Ahmedabad Sabarmati", 23.0225, 72.5714, "Ahmedabad", "Gujarat"),
        ("GJ-02", "Rajkot Saurashtra Ridge", 22.3039, 70.8022, "Rajkot", "Gujarat"),
        ("GJ-03", "Surat Tapi Basin", 21.1702, 72.8311, "Surat", "Gujarat"),
        ("GJ-04", "Kutch Saline Aquifer", 23.2420, 69.6669, "Kutch", "Gujarat"),
        ("GJ-05", "Vadodara Central Well", 22.3072, 73.1812, "Vadodara", "Gujarat"),
        ("UP-01", "Kanpur Industrial Ganga", 26.4499, 80.3319, "Kanpur", "Uttar Pradesh"),
        ("UP-02", "Lucknow Gomti Basin", 26.8467, 80.9462, "Lucknow", "Uttar Pradesh"),
        ("UP-03", "Varanasi Plains Well", 25.3176, 82.9739, "Varanasi", "Uttar Pradesh"),
        ("UP-04", "Agra Yamuna Aquifer", 27.1767, 78.0081, "Agra", "Uttar Pradesh"),
        ("UP-05", "Meerut Agri Tube Well", 28.9845, 77.7064, "Meerut", "Uttar Pradesh"),
        ("KA-01", "Bengaluru IT Belt", 12.9716, 77.5946, "Bengaluru", "Karnataka"),
        ("KA-02", "Mysuru Cauvery Upper", 12.2958, 76.6394, "Mysuru", "Karnataka"),
        ("KA-03", "Hubli Dry Zone Well", 15.3647, 75.1240, "Hubli", "Karnataka"),
        ("KA-04", "Mangaluru Coastal Well", 12.9141, 74.8560, "Mangaluru", "Karnataka"),
        ("AP-01", "Vijayawada Krishna Delta", 16.5062, 80.6480, "Vijayawada", "Andhra Pradesh"),
        ("AP-02", "Visakhapatnam Coastal", 17.6868, 83.2185, "Visakhapatnam", "Andhra Pradesh"),
        ("TS-01", "Hyderabad Urban Basalt", 17.3850, 78.4867, "Hyderabad", "Telangana"),
        ("TS-02", "Warangal Agri Aquifer", 17.9689, 79.5941, "Warangal", "Telangana"),
        ("WB-01", "Kolkata Deltaic Zone", 22.5726, 88.3639, "Kolkata", "West Bengal"),
        ("WB-02", "Siliguri Foothills Well", 26.7271, 88.3953, "Siliguri", "West Bengal"),
        ("BR-01", "Patna Gangetic Plain", 25.5941, 85.1376, "Patna", "Bihar"),
        ("MP-01", "Bhopal Central Ridge", 23.2599, 77.4126, "Bhopal", "Madhya Pradesh"),
        ("MP-02", "Indore Malwa Plateau", 22.7196, 75.8577, "Indore", "Madhya Pradesh"),
        ("HR-01", "Gurugram Depleted Zone", 28.4595, 77.0266, "Gurugram", "Haryana")
    ]
    
    random.seed(42)
    wells_data_expanded = []
    for i in range(5600):
        bw = wells_data[i % len(wells_data)]
        w_id = f"DWLR-{i+1:04d}"
        w_name = f"{bw[4]} Station #{i+1}"
        lat_offset = random.uniform(-0.4, 0.4)
        lon_offset = random.uniform(-0.4, 0.4)
        w_lat = round(bw[2] + lat_offset, 4)
        w_lon = round(bw[3] + lon_offset, 4)
        w_region = bw[4]
        w_state = bw[5]
        wells_data_expanded.append((w_id, w_name, w_lat, w_lon, w_region, w_state))

    cursor.executemany("""
    INSERT INTO wells (id, name, lat, lon, region, state)
    VALUES (?, ?, ?, ?, ?, ?)
    """, wells_data_expanded)
    
    thresholds_data = [(w[0], 8.0, 10.0) for w in wells_data_expanded]
    cursor.executemany("""
    INSERT INTO thresholds (well_id, warning, critical)
    VALUES (?, ?, ?)
    """, thresholds_data)
    
    conn.commit()
    conn.close()

# -------------------------------------------------------------
# AI FORECAST ENGINE (RIDGE REGRESSION)
# -------------------------------------------------------------
def train_and_forecast(well_id, forecast_days=90):
    conn = get_db_connection()
    df_cgwb = pd.read_sql_query("""
        SELECT timestamp, water_level FROM readings
        WHERE well_id = ? AND timestamp < '2018-01-01 00:00:00'
        ORDER BY timestamp ASC
    """, conn, params=(well_id,))
    
    df_live = pd.read_sql_query("""
        SELECT timestamp, water_level FROM (
            SELECT timestamp, water_level FROM readings
            WHERE well_id = ? AND timestamp >= '2018-01-01 00:00:00'
            ORDER BY timestamp DESC LIMIT 30
        ) ORDER BY timestamp ASC
    """, conn, params=(well_id,))
    conn.close()
    
    if df_cgwb.empty and df_live.empty:
        return {"error": f"No data found for well {well_id}"}
        
    df_hist = pd.concat([df_cgwb, df_live], ignore_index=True)
    df_hist['timestamp'] = pd.to_datetime(df_hist['timestamp'])
    
    start_date = df_hist['timestamp'].min()
    df_hist['days_since_start'] = (df_hist['timestamp'] - start_date).dt.days
    df_hist['day_of_year'] = df_hist['timestamp'].dt.dayofyear
    df_hist['sin_season'] = np.sin(2 * np.pi * df_hist['day_of_year'] / 365.25)
    df_hist['cos_season'] = np.cos(2 * np.pi * df_hist['day_of_year'] / 365.25)
    
    X = df_hist[['days_since_start', 'sin_season', 'cos_season']].values
    y = df_hist['water_level'].values
    
    model = Ridge(alpha=1.0)
    model.fit(X, y)
    
    y_pred = model.predict(X)
    residuals = y - y_pred
    std_error = np.std(residuals)
    
    from sklearn.metrics import r2_score
    r2_score_val = r2_score(y, y_pred)
    
    last_date = df_hist['timestamp'].max()
    future_dates = [last_date + timedelta(days=i) for i in range(1, forecast_days + 1)]
    future_days_since_start = [(d - start_date).days for d in future_dates]
    future_day_of_year = [d.timetuple().tm_yday for d in future_dates]
    future_sin = np.sin(2 * np.pi * np.array(future_day_of_year) / 365.25)
    future_cos = np.cos(2 * np.pi * np.array(future_day_of_year) / 365.25)
    
    X_future = np.column_stack((future_days_since_start, future_sin, future_cos))
    y_future = model.predict(X_future)
    
    confidence_score = round(max(70.0, min(98.5, 70.0 + (r2_score_val * 40.0))), 1)
    
    if confidence_score >= 95.0:
        z_multiplier = 1.96 + (confidence_score - 95.0) * (2.58 - 1.96) / 3.5
    elif confidence_score >= 90.0:
        z_multiplier = 1.64 + (confidence_score - 90.0) * (1.96 - 1.64) / 5.0
    elif confidence_score >= 80.0:
        z_multiplier = 1.28 + (confidence_score - 80.0) * (1.64 - 1.28) / 10.0
    else:
        z_multiplier = 1.0 + (confidence_score - 50.0) * (1.28 - 1.0) / 30.0
        
    ci_half_width = z_multiplier * std_error * (1.0 + 0.005 * np.arange(1, forecast_days + 1))
    lower_bound = y_future - ci_half_width
    upper_bound = y_future + ci_half_width
    
    lower_bound = np.clip(lower_bound, 0.1, 150.0)
    upper_bound = np.clip(upper_bound, 0.1, 150.0)
    
    history = [
        {
            "date": row['timestamp'].strftime("%Y-%m-%d %H:%M:%S") if row['timestamp'].year >= 2018 else row['timestamp'].strftime("%Y-%m-%d"),
            "level": round(row['water_level'], 2)
        }
        for _, row in df_hist.tail(120).iterrows()
    ]
    
    forecast = [
        {
            "date": date.strftime("%Y-%m-%d"),
            "level": round(level, 2),
            "lower": round(low, 2),
            "upper": round(up, 2)
        }
        for date, level, low, up in zip(future_dates, y_future, lower_bound, upper_bound)
    ]
    
    return {
        "well_id": well_id,
        "history": history,
        "forecast": forecast,
        "metrics": {
            "r2_score": round(r2_score_val, 3),
            "std_error": round(std_error, 3),
            "margin_of_error": round(std_error * z_multiplier, 3),
            "confidence_level": confidence_score
        }
    }

# -------------------------------------------------------------
# ALERTS & INCIDENT ENGINE
# -------------------------------------------------------------
def check_and_trigger_alerts(well_id, water_level, wells_cache=None, thresholds_cache=None, recent_readings=None, save_to_db=True):
    well_name = f"Well {well_id}"
    well_state = "Unknown"
    warning_th = 8.0
    critical_th = 10.0
    
    if wells_cache is not None and well_id in wells_cache:
        well = wells_cache[well_id]
        well_name = well.get("name", well_name)
        well_state = well.get("state", well_state)
    else:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT name, state FROM wells WHERE id = ?", (well_id,))
        well = cursor.fetchone()
        if well:
            well_name = well["name"]
            well_state = well["state"]
        conn.close()
    
    if thresholds_cache is not None and well_id in thresholds_cache:
        th = thresholds_cache[well_id]
        warning_th = th.get("warning", warning_th)
        critical_th = th.get("critical", critical_th)
    else:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT warning, critical FROM thresholds WHERE well_id = ?", (well_id,))
        threshold = cursor.fetchone()
        if threshold:
            warning_th = threshold["warning"]
            critical_th = threshold["critical"]
        conn.close()
    
    if recent_readings is None:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            SELECT water_level FROM readings 
            WHERE well_id = ? 
            ORDER BY timestamp DESC LIMIT 30
        """, (well_id,))
        recent_readings = [row["water_level"] for row in cursor.fetchall()]
        conn.close()
    
    alert_type = None
    alert_msg = ""
    
    if water_level >= critical_th:
        alert_type = "CRITICAL"
        alert_msg = f"CRITICAL: Water level depth at {well_name} ({well_id}, {well_state}) is {water_level}m, exceeding the critical threshold of {critical_th}m!"
    elif water_level >= warning_th:
        alert_type = "WARNING"
        alert_msg = f"WARNING: Water level depth at {well_name} ({well_id}, {well_state}) is {water_level}m, exceeding the warning threshold of {warning_th}m."
        
    if alert_type is None and len(recent_readings) >= 10:
        mean_val = np.mean(recent_readings)
        std_val = np.std(recent_readings)
        
        if std_val > 0.05:
            z_score = (water_level - mean_val) / std_val
            if z_score > 2.5:
                alert_type = "ANOMALY"
                alert_msg = f"ANOMALY DETECTED: Sudden drop in water level at {well_name} ({well_id}) to {water_level}m. Z-score: {round(z_score, 2)} (historical mean: {round(mean_val, 2)}m, std: {round(std_val, 2)}m)."
                
    if alert_type:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        
        if save_to_db:
            print(f"[{timestamp}] [ALERT - {alert_type}] {alert_msg}")
            conn = get_db_connection()
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO alerts (well_id, type, message, fired_at, status)
                VALUES (?, ?, ?, ?, 'ACTIVE')
            """, (well_id, alert_type, alert_msg, timestamp, ))
            conn.commit()
            conn.close()
            
            send_sms_notification(alert_msg)
            send_email_notification(alert_type, alert_msg)
        
        return {
            "well_id": well_id,
            "type": alert_type,
            "message": alert_msg,
            "fired_at": timestamp
        }
        
    return None

def send_sms_notification(message):
    if TWILIO_SID and TWILIO_TOKEN and TWILIO_FROM and TWILIO_TO:
        try:
            from twilio.rest import Client as TwilioClient
            client = TwilioClient(TWILIO_SID, TWILIO_TOKEN)
            client.messages.create(body=message, from_=TWILIO_FROM, to=TWILIO_TO)
            print("[SMS] Twilio message sent successfully.")
        except Exception as e:
            print(f"[SMS] Error sending Twilio SMS: {e}")
    else:
        print("[SMS Simulation] SMS would say: " + message)

def send_email_notification(alert_type, message):
    if SENDGRID_KEY and SENDGRID_FROM and SENDGRID_TO:
        try:
            from sendgrid import SendGridAPIClient
            from sendgrid.helpers.mail import Mail
            sg = SendGridAPIClient(SENDGRID_KEY)
            email = Mail(
                from_email=SENDGRID_FROM,
                to_emails=SENDGRID_TO,
                subject=f"AquaMind AI - [{alert_type}] Alert",
                html_content=f"<h3>AquaMind AI Notification Engine</h3><p>{message}</p><p>Time: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}</p>"
            )
            sg.send(email)
            print("[EMAIL] SendGrid email sent successfully.")
        except Exception as e:
            print(f"[EMAIL] Error sending SendGrid email: {e}")
    else:
        print("[EMAIL Simulation] Email body: " + message)

# -------------------------------------------------------------
# MQTT CLIENT RECEIVER
# -------------------------------------------------------------
class MQTTListener:
    def __init__(self, broker="broker.hivemq.com", port=1883, topic="aquamind/groundwater/level"):
        self.broker = broker
        self.port = port
        self.topic = topic
        self.client = None
        self.on_message_callback = None
        
    def set_on_message_callback(self, callback):
        self.on_message_callback = callback
        
    def start(self):
        try:
            self.client = mqtt.Client()
            self.client.on_message = self._on_message
            self.client.connect(self.broker, self.port, 60)
            self.client.subscribe(self.topic)
            self.client.loop_start()
            return True
        except Exception as e:
            print(f"[MQTT Listener Error] {e}")
            return False
            
    def _on_message(self, client, userdata, msg):
        if not self.on_message_callback:
            return
        try:
            payload = json.loads(msg.payload.decode())
            well_id = payload.get("well_id")
            water_level = payload.get("water_level")
            timestamp = payload.get("timestamp")
            if well_id and water_level is not None:
                self.on_message_callback(well_id, water_level, timestamp)
        except Exception as e:
            print(f"[MQTT Listener parsing error] {e}")
            
    def stop(self):
        if self.client:
            self.client.loop_stop()
            self.client.disconnect()

# -------------------------------------------------------------
# FASTAPI SERVER & DASHBOARD CONTROL
# -------------------------------------------------------------
app = FastAPI(title="AquaMind AI - Groundwater Intelligence API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

active_websockets: Set[WebSocket] = set()
mqtt_listener = None

wells_cache: Dict[str, Dict] = {}
thresholds_cache: Dict[str, Dict] = {}
latest_readings_cache: Dict[str, Dict] = {}
recent_readings_deques: Dict[str, deque] = {}
active_alerts_cache: Dict[str, str] = {}

pending_readings_queue = queue.Queue()
pending_alerts_queue = queue.Queue()

class ReadingIngest(BaseModel):
    well_id: str
    water_level: float
    timestamp: str = None

class ReadingBatchIngest(BaseModel):
    readings: List[ReadingIngest]

class ThresholdConfig(BaseModel):
    well_id: str
    warning: float
    critical: float

class InspectionSubmit(BaseModel):
    well_id: str
    notes: str
    photo_url: str = None
    latitude: float = None
    longitude: float = None

def db_batch_writer():
    print("[DB Batch Writer] Started background worker thread.")
    while True:
        time.sleep(1.0)
        
        readings = []
        while not pending_readings_queue.empty():
            try:
                readings.append(pending_readings_queue.get_nowait())
            except queue.Empty:
                break
                
        alerts_list = []
        while not pending_alerts_queue.empty():
            try:
                alerts_list.append(pending_alerts_queue.get_nowait())
            except queue.Empty:
                break
                
        if not readings and not alerts_list:
            continue
            
        try:
            conn = get_db_connection()
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            cursor = conn.cursor()
            
            if readings:
                cursor.executemany("""
                    INSERT INTO readings (well_id, timestamp, water_level)
                    VALUES (?, ?, ?)
                """, [(r['well_id'], r['timestamp'], r['water_level']) for r in readings])
                
            if alerts_list:
                cursor.executemany("""
                    INSERT INTO alerts (well_id, type, message, fired_at, status)
                    VALUES (?, ?, ?, ?, 'ACTIVE')
                """, [(a['well_id'], a['type'], a['message'], a['fired_at']) for a in alerts_list])
                
            conn.commit()
            conn.close()
            
            print(f"[DB Batch Writer] Wrote {len(readings)} readings and {len(alerts_list)} alerts to database.")
            
            for _ in range(len(readings)):
                pending_readings_queue.task_done()
            for _ in range(len(alerts_list)):
                pending_alerts_queue.task_done()
        except Exception as e:
            print(f"[DB Batch Writer Error] {e}")

def process_incoming_reading(well_id: str, water_level: float, timestamp: str):
    if not timestamp:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        
    try:
        latest_readings_cache[well_id] = {
            "water_level": water_level,
            "timestamp": timestamp
        }
        
        if well_id not in recent_readings_deques:
            recent_readings_deques[well_id] = deque(maxlen=30)
        recent_readings_deques[well_id].append(water_level)
        
        triggered_alert = check_and_trigger_alerts(
            well_id, water_level, wells_cache, thresholds_cache, list(recent_readings_deques[well_id]), save_to_db=False
        )
        
        well_data = wells_cache.get(well_id, {})
        current_active_type = active_alerts_cache.get(well_id)
        new_alert_type = triggered_alert["type"] if triggered_alert else None
        
        db_alert = None
        
        if new_alert_type != current_active_type:
            active_alerts_cache[well_id] = new_alert_type
            if triggered_alert:
                db_alert = {
                    "well_id": well_id,
                    "type": triggered_alert["type"],
                    "message": triggered_alert["message"],
                    "fired_at": triggered_alert["fired_at"]
                }
            else:
                resolved_msg = f"RESOLVED: Water level at {well_data.get('name', well_id)} has returned to normal ({water_level}m)."
                db_alert = {
                    "well_id": well_id,
                    "type": "RESOLVED",
                    "message": resolved_msg,
                    "fired_at": timestamp
                }
                triggered_alert = db_alert
        else:
            triggered_alert = None
        
        broadcast_data = {
            "well_id": well_id,
            "name": well_data.get("name", f"Well {well_id}"),
            "lat": well_data.get("lat"),
            "lon": well_data.get("lon"),
            "region": well_data.get("region"),
            "state": well_data.get("state"),
            "water_level": water_level,
            "timestamp": timestamp,
            "alert": triggered_alert
        }
        
        try:
            loop = asyncio.get_event_loop()
        except RuntimeError:
            loop = None
            
        if loop and loop.is_running():
            asyncio.run_coroutine_threadsafe(broadcast_to_clients(broadcast_data), loop)
        else:
            new_loop = asyncio.new_event_loop()
            new_loop.run_until_complete(broadcast_to_clients(broadcast_data))
            new_loop.close()
            
        pending_readings_queue.put({
            "well_id": well_id,
            "timestamp": timestamp,
            "water_level": water_level
        })
        
        if db_alert:
            pending_alerts_queue.put(db_alert)
            
    except Exception as e:
        print(f"[Error processing reading] {e}")

async def broadcast_to_clients(data: dict):
    if not active_websockets:
        return
    payload = json.dumps(data)
    disconnected = set()
    for websocket in list(active_websockets):
        try:
            await websocket.send_text(payload)
        except Exception:
            disconnected.add(websocket)
    for ws in disconnected:
        active_websockets.discard(ws)

async def broadcast_batch_to_clients(data_list: list):
    if not active_websockets:
        return
    payload = json.dumps(data_list)
    disconnected = set()
    for websocket in list(active_websockets):
        try:
            await websocket.send_text(payload)
        except Exception:
            disconnected.add(websocket)
    for ws in disconnected:
        active_websockets.discard(ws)

# Lifespan handlers
@app.on_event("startup")
def startup_event():
    init_db()
    
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM readings")
    readings_count = cursor.fetchone()[0]
    conn.close()
    
    if readings_count == 0:
        print("Database contains no readings. Seeding simulated baseline...")
        # Fallback to local import or generation if required
        
    print("[Startup] Loading database tables into memory caches...")
    conn = get_db_connection()
    cursor = conn.cursor()
    
    cursor.execute("SELECT id, name, lat, lon, region, state FROM wells")
    for row in cursor.fetchall():
        wells_cache[row["id"]] = {
            "name": row["name"],
            "lat": row["lat"],
            "lon": row["lon"],
            "region": row["region"],
            "state": row["state"]
        }
        
    cursor.execute("SELECT well_id, warning, critical FROM thresholds")
    for row in cursor.fetchall():
        thresholds_cache[row["well_id"]] = {
            "warning": row["warning"],
            "critical": row["critical"]
        }
        
    print("[Startup] Loading latest readings and historical deques...")
    well_ids = list(wells_cache.keys())
    for w_id in well_ids:
        cursor.execute("""
            SELECT water_level, timestamp FROM readings
            WHERE well_id = ?
            ORDER BY timestamp DESC LIMIT 30
        """, (w_id,))
        rows = cursor.fetchall()
        if rows:
            latest_readings_cache[w_id] = {
                "water_level": rows[0]["water_level"],
                "timestamp": rows[0]["timestamp"]
            }
            recent_readings_deques[w_id] = deque(maxlen=30)
            for r in reversed(rows):
                recent_readings_deques[w_id].append(r["water_level"])
        
    print("[Startup] Loading active alerts cache...")
    try:
        for w_id in well_ids:
            cursor.execute("""
                SELECT type FROM alerts
                WHERE well_id = ?
                ORDER BY fired_at DESC LIMIT 1
            """, (w_id,))
            row = cursor.fetchone()
            if row and row["type"] != "RESOLVED":
                active_alerts_cache[w_id] = row["type"]
    except Exception as e:
        print(f"[Startup] Active alerts cache load failed: {e}")
        
    conn.close()
    print(f"[Startup] Cache loaded: {len(wells_cache)} wells, {len(thresholds_cache)} thresholds, {len(latest_readings_cache)} readings.")
    
    writer_thread = threading.Thread(target=db_batch_writer, daemon=True)
    writer_thread.start()
    
    global mqtt_listener
    mqtt_listener = MQTTListener()
    mqtt_listener.set_on_message_callback(process_incoming_reading)
    success = mqtt_listener.start()
    if success:
        print("[Startup] MQTT telemetry background listener active.")
    else:
        print("[Startup] MQTT listener failed. Fallback to HTTP/WS ingestion.")

@app.on_event("shutdown")
def shutdown_event():
    global mqtt_listener
    if mqtt_listener:
        mqtt_listener.stop()
        print("[Shutdown] MQTT background listener stopped.")

# REST Endpoints
@app.get("/health")
def health():
    return {"status": "ok", "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}

@app.get("/wells")
def get_wells():
    wells_list = []
    for well_id, well in wells_cache.items():
        th = thresholds_cache.get(well_id, {})
        warning = th.get("warning") or 8.0
        critical = th.get("critical") or 10.0
        
        latest = latest_readings_cache.get(well_id, {})
        level = latest.get("water_level")
        last_reading_time = latest.get("timestamp")
        
        status = "safe"
        if level is not None:
            if level >= critical:
                status = "critical"
            elif level >= warning:
                status = "warning"
                
        wells_list.append({
            "id": well_id,
            "name": well.get("name"),
            "lat": well.get("lat"),
            "lon": well.get("lon"),
            "region": well.get("region"),
            "state": well.get("state"),
            "water_level": level,
            "last_reading_time": last_reading_time,
            "warning": warning,
            "critical": critical,
            "status": status
        })
    return wells_list

@app.get("/wells/{well_id}")
def get_well_details(well_id: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    
    cursor.execute("SELECT * FROM wells WHERE id = ?", (well_id,))
    well_row = cursor.fetchone()
    if not well_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Well not found")
        
    well = dict(well_row)
    
    cursor.execute("SELECT warning, critical FROM thresholds WHERE well_id = ?", (well_id,))
    threshold_row = cursor.fetchone()
    well["warning_threshold"] = threshold_row["warning"] if threshold_row else 8.0
    well["critical_threshold"] = threshold_row["critical"] if threshold_row else 10.0
    
    cursor.execute("""
        SELECT timestamp, water_level FROM readings
        WHERE well_id = ?
        ORDER BY timestamp DESC LIMIT 30
    """, (well_id,))
    readings = [dict(row) for row in cursor.fetchall()]
    well["recent_readings"] = readings[::-1]
    well["current_level"] = readings[0]["water_level"] if readings else None
    
    conn.close()
    return well

@app.get("/forecast/{well_id}")
def get_forecast(well_id: str):
    res = train_and_forecast(well_id)
    if "error" in res:
        raise HTTPException(status_code=404, detail=res["error"])
    return res

@app.post("/alerts/configure")
def configure_thresholds(config: ThresholdConfig):
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT id FROM wells WHERE id = ?", (config.well_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Well not found")
            
        cursor.execute("""
            INSERT INTO thresholds (well_id, warning, critical)
            VALUES (?, ?, ?)
            ON CONFLICT(well_id) DO UPDATE SET
                warning = excluded.warning,
                critical = excluded.critical
        """, (config.well_id, config.warning, config.critical))
        conn.commit()
        
        thresholds_cache[config.well_id] = {
            "warning": config.warning,
            "critical": config.critical
        }
        
        return {"status": "success", "message": f"Thresholds updated for {config.well_id}."}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.get("/alerts/history")
def get_alerts():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT a.*, w.name as well_name, w.region, w.state 
        FROM alerts a
        JOIN wells w ON a.well_id = w.id
        ORDER BY a.fired_at DESC LIMIT 100
    """)
    alerts_list = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return alerts_list

@app.post("/inspections")
def submit_inspection(inspection: InspectionSubmit):
    conn = get_db_connection()
    cursor = conn.cursor()
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        cursor.execute("""
            INSERT INTO inspections (well_id, timestamp, notes, photo_url, latitude, longitude)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (
            inspection.well_id,
            timestamp,
            inspection.notes,
            inspection.photo_url or "/dwlr_well_station.png",
            inspection.latitude,
            inspection.longitude
        ))
        conn.commit()
        return {"status": "success", "message": "Field inspection submitted.", "timestamp": timestamp}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.get("/inspections")
def get_inspections():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT i.*, w.name as well_name, w.state 
        FROM inspections i
        JOIN wells w ON i.well_id = w.id
        ORDER BY i.timestamp DESC
    """)
    inspections_list = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return inspections_list

@app.post("/api/ingest")
def ingest_reading(reading: ReadingIngest):
    process_incoming_reading(reading.well_id, reading.water_level, reading.timestamp)
    return {"status": "received", "well_id": reading.well_id, "level": reading.water_level}

@app.post("/api/ingest/batch")
def ingest_batch(payload: ReadingBatchIngest):
    processed_count = 0
    broadcasts = []
    
    for r in payload.readings:
        well_id = r.well_id
        water_level = r.water_level
        timestamp = r.timestamp
        if not timestamp:
            timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            
        latest_readings_cache[well_id] = {
            "water_level": water_level,
            "timestamp": timestamp
        }
        if well_id not in recent_readings_deques:
            recent_readings_deques[well_id] = deque(maxlen=30)
        recent_readings_deques[well_id].append(water_level)
        
        triggered_alert = check_and_trigger_alerts(
            well_id, water_level, wells_cache, thresholds_cache, list(recent_readings_deques[well_id]), save_to_db=False
        )
        
        well_data = wells_cache.get(well_id, {})
        current_active_type = active_alerts_cache.get(well_id)
        new_alert_type = triggered_alert["type"] if triggered_alert else None
        
        db_alert = None
        if new_alert_type != current_active_type:
            active_alerts_cache[well_id] = new_alert_type
            if triggered_alert:
                db_alert = {
                    "well_id": well_id,
                    "type": triggered_alert["type"],
                    "message": triggered_alert["message"],
                    "fired_at": triggered_alert["fired_at"]
                }
            else:
                resolved_msg = f"RESOLVED: Water level at {well_data.get('name', well_id)} has returned to normal ({water_level}m)."
                db_alert = {
                    "well_id": well_id,
                    "type": "RESOLVED",
                    "message": resolved_msg,
                    "fired_at": timestamp
                }
                triggered_alert = db_alert
        else:
            triggered_alert = None
            
        broadcasts.append({
            "well_id": well_id,
            "name": well_data.get("name", f"Well {well_id}"),
            "lat": well_data.get("lat"),
            "lon": well_data.get("lon"),
            "region": well_data.get("region"),
            "state": well_data.get("state"),
            "water_level": water_level,
            "timestamp": timestamp,
            "alert": triggered_alert
        })
        
        pending_readings_queue.put({
            "well_id": well_id,
            "timestamp": timestamp,
            "water_level": water_level
        })
        
        if db_alert:
            pending_alerts_queue.put(db_alert)
            
        processed_count += 1
        
    if broadcasts and active_websockets:
        alerts_broadcast = [b for b in broadcasts if b["alert"] is not None]
        non_alerts_broadcast = [b for b in broadcasts if b["alert"] is None]
        sample_size = min(len(non_alerts_broadcast), 100)
        sampled_non_alerts = random.sample(non_alerts_broadcast, sample_size) if non_alerts_broadcast else []
        smart_broadcasts = alerts_broadcast + sampled_non_alerts
        
        try:
            loop = asyncio.get_event_loop()
        except RuntimeError:
            loop = None
            
        if loop and loop.is_running():
            asyncio.run_coroutine_threadsafe(broadcast_batch_to_clients(smart_broadcasts), loop)
        else:
            new_loop = asyncio.new_event_loop()
            new_loop.run_until_complete(broadcast_batch_to_clients(smart_broadcasts))
            new_loop.close()
            
    return {"status": "received", "count": processed_count}

@app.websocket("/ws/live")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    active_websockets.add(websocket)
    print(f"[WebSocket] Client connected. Active clients: {len(active_websockets)}")
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        active_websockets.discard(websocket)
        print(f"[WebSocket] Client disconnected. Active clients: {len(active_websockets)}")
    except Exception as e:
        print(f"[WebSocket] Exception on websocket: {e}")
        active_websockets.discard(websocket)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)

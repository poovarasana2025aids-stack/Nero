import paho.mqtt.client as mqtt
import json
import time
import random
import argparse
import requests
from datetime import datetime

import sqlite3
import os

# Connect to database to load the actual well IDs dynamically
DB_PATH = os.path.join(os.path.dirname(__file__), "aquamind.db")
def load_well_ids():
    try:
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM wells")
        rows = cursor.fetchall()
        conn.close()
        if rows:
            return [row[0] for row in rows]
    except Exception as e:
        print(f"[Simulator] Failed to load well IDs from database: {e}")
    return [f"DWLR-{i+1:04d}" for i in range(5600)]

WELL_IDS = load_well_ids()

def main():
    parser = argparse.ArgumentParser(description="AquaMind AI - Telemetry Sensor Simulator")
    parser.add_argument("--broker", type=str, default="broker.hivemq.com", help="MQTT Broker URL")
    parser.add_argument("--port", type=int, default=1883, help="MQTT Broker Port")
    parser.add_argument("--topic", type=str, default="aquamind/groundwater/level", help="MQTT Topic")
    parser.add_argument("--mode", type=str, choices=["normal", "warning", "critical", "mixed"], default="mixed", 
                        help="Telemetry mode: normal (4-8m), warning (2-4m), critical (<2m), mixed (random)")
    parser.add_argument("--well", type=str, default=None, help="Target specific well ID (e.g. DWLR-0001)")
    parser.add_argument("--interval", type=float, default=1.0, help="Transmission interval in seconds")
    parser.add_argument("--http", action="store_true", help="Use HTTP POST ingestion instead of MQTT")
    parser.add_argument("--http-url", type=str, default="http://127.0.0.1:8000/api/ingest", help="HTTP Ingest URL")
    parser.add_argument("--no-batch", action="store_true", help="Disable batch mode (send single readings instead of 5600 at once)")
    
    args = parser.parse_args()
    
    # Force HTTP mode by default if simulating all 5,600 wells in batch
    use_batch = not args.no_batch and not args.well and args.http
    
    print("==============================================")
    print("      AQUAMIND AI - TELEMETRY SIMULATOR       ")
    print("==============================================")
    print(f"Mode:         {args.mode.upper()}")
    print(f"Interval:     {args.interval}s")
    print(f"Total Wells:  {len(WELL_IDS)}")
    if args.http:
        if use_batch:
            batch_url = args.http_url.replace("/api/ingest", "/api/ingest/batch")
            print(f"Protocol:     HTTP BATCH POST -> {batch_url}")
        else:
            print(f"Protocol:     HTTP POST -> {args.http_url}")
    else:
        print(f"Protocol:     MQTT -> {args.broker}:{args.port} (topic: {args.topic})")
    print("Press Ctrl+C to terminate simulation.")
    print("----------------------------------------------")
    
    # Establish MQTT connection if using MQTT
    mqtt_client = None
    if not args.http:
        try:
            mqtt_client = mqtt.Client()
            mqtt_client.connect(args.broker, args.port, 60)
            mqtt_client.loop_start()
            print("[SIM] Connected to MQTT broker successfully.")
        except Exception as e:
            print(f"[SIM] MQTT connection failed: {e}")
            print("[SIM] Switching to HTTP mode fallback...")
            args.http = True
            use_batch = not args.no_batch and not args.well

    try:
        while True:
            timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            
            if args.http and use_batch:
                # 1. HTTP Ingest in Batch mode: compile readings
                readings = []
                # If we have too many wells, sample 5,600 of them to keep telemetry transmission rate optimized
                target_ids = random.sample(WELL_IDS, min(len(WELL_IDS), 5600)) if len(WELL_IDS) > 5600 else WELL_IDS
                for well_id in target_ids:
                    if args.mode == "normal":
                        water_level = random.uniform(1.0, 7.9)
                    elif args.mode == "warning":
                        water_level = random.uniform(8.0, 9.9)
                    elif args.mode == "critical":
                        water_level = random.uniform(10.0, 15.0)
                    else: # mixed
                        r = random.random()
                        if r < 0.75: # 75% normal
                            water_level = random.uniform(1.0, 7.9)
                        elif r < 0.92: # 17% warning
                            water_level = random.uniform(8.0, 9.9)
                        else: # 8% critical
                            water_level = random.uniform(10.0, 15.0)
                            
                    readings.append({
                        "well_id": well_id,
                        "water_level": round(water_level, 2),
                        "timestamp": timestamp
                    })
                
                batch_url = args.http_url.replace("/api/ingest", "/api/ingest/batch")
                try:
                    start_t = time.time()
                    res = requests.post(batch_url, json={"readings": readings}, timeout=10)
                    elapsed = time.time() - start_t
                    if res.status_code == 200:
                        print(f"[SIM -> HTTP BATCH] Sent {len(readings)} readings. Server processing took {round(elapsed*1000, 2)}ms | Response: {res.json()}")
                    else:
                        print(f"[SIM -> HTTP BATCH] Error: Server returned {res.status_code} - {res.text}")
                except Exception as e:
                    print(f"[SIM -> HTTP BATCH] Request failed: {e}")
            else:
                # 2. Single Reading mode (individual HTTP POST or MQTT publish)
                well_id = args.well if args.well and args.well in WELL_IDS else random.choice(WELL_IDS)
                
                if args.mode == "normal":
                    water_level = random.uniform(1.0, 7.9)
                elif args.mode == "warning":
                    water_level = random.uniform(8.0, 9.9)
                elif args.mode == "critical":
                    water_level = random.uniform(10.0, 15.0)
                else: # mixed
                    r = random.random()
                    if r < 0.75:
                        water_level = random.uniform(1.0, 7.9)
                    elif r < 0.92:
                        water_level = random.uniform(8.0, 9.9)
                    else:
                        water_level = random.uniform(10.0, 15.0)
                
                payload = {
                    "well_id": well_id,
                    "water_level": round(water_level, 2),
                    "timestamp": timestamp
                }
                
                payload_str = json.dumps(payload)
                
                if args.http:
                    try:
                        res = requests.post(args.http_url, json=payload, timeout=3)
                        if res.status_code == 200:
                            print(f"[SIM -> HTTP] Sent: {well_id} = {payload['water_level']}m | Response: {res.json()}")
                        else:
                            print(f"[SIM -> HTTP] Error: Server returned {res.status_code} - {res.text}")
                    except Exception as e:
                        print(f"[SIM -> HTTP] Request failed: {e}")
                else:
                    try:
                        mqtt_client.publish(args.topic, payload_str)
                        print(f"[SIM -> MQTT] Published: {well_id} = {payload['water_level']}m")
                    except Exception as e:
                        print(f"[SIM -> MQTT] Publish failed: {e}")
                        
            time.sleep(args.interval)
            
    except KeyboardInterrupt:
        print("\n[SIM] Stopping simulator...")
        if mqtt_client:
            mqtt_client.loop_stop()
            mqtt_client.disconnect()
        print("[SIM] Simulator stopped.")

if __name__ == "__main__":
    main()

import sqlite3
import pandas as pd
import numpy as np
import os
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(__file__), "aquamind.db")

def generate_historical_data():
    print("Generating historical groundwater data...")
    
    # Connect to db to get the seeded wells
    if not os.path.exists(DB_PATH):
        # Initialize database first if not exists
        from main import init_db
        init_db()
        
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT id, name, state FROM wells")
    wells = cursor.fetchall()
    
    start_date = datetime.now() - timedelta(days=30)
    
    all_readings = []
    
    for well_id, name, state in wells:
        # Define baseline water levels and trends based on state/location
        if state == "Rajasthan":
            base_level = 3.5  # Dry region
            depletion_rate = -0.003  # Severe annual depletion
            seasonal_amplitude = 1.2  # Moderate monsoon recharge
        elif state == "Punjab" or state == "Haryana":
            base_level = 4.2
            depletion_rate = -0.0025  # High irrigation extraction
            seasonal_amplitude = 1.0
        elif state == "Tamil Nadu" or state == "Karnataka":
            base_level = 5.5
            depletion_rate = -0.001
            seasonal_amplitude = 2.0  # Strong monsoon influence
        elif state == "Maharashtra" or state == "Gujarat":
            base_level = 4.8
            depletion_rate = -0.0015
            seasonal_amplitude = 1.8
        else: # Ganga plains, West Bengal, Bihar (Rich aquifer but high use)
            base_level = 6.5
            depletion_rate = -0.0005
            seasonal_amplitude = 1.5
            
        # Add some random variance to baseline per well to make them unique
        base_level += np.random.uniform(-1.0, 1.0)
        
        for day in range(30):
            current_date = start_date + timedelta(days=day)
            day_of_year = current_date.timetuple().tm_yday
            
            # Seasonal effect (Monsoon peaks around Aug/Sep, day 240. Summer low around May, day 140)
            # We model this using a shifted cosine wave
            # Shift by ~240 days so peak is in late August
            seasonality = seasonal_amplitude * np.cos(2 * np.pi * (day_of_year - 240) / 365.0)
            
            # Trend component
            trend = depletion_rate * day
            
            # Random daily noise
            noise = np.random.normal(0, 0.15)
            
            # Calculate final water level
            water_level = base_level + trend + seasonality + noise
            
            # Ensure water level stays in a realistic range (never completely negative, max out at physical well depth)
            water_level = max(0.2, min(12.0, water_level))
            
            all_readings.append({
                "well_id": well_id,
                "timestamp": current_date.strftime("%Y-%m-%d %H:%M:%S"),
                "water_level": round(water_level, 2)
            })
            
    df = pd.DataFrame(all_readings)
    csv_path = os.path.join(os.path.dirname(__file__), "data.csv")
    df.to_csv(csv_path, index=False)
    print(f"Saved {len(df)} readings to {csv_path}")
    
    # Save to SQLite database
    print("Seeding database with historical readings...")
    cursor.execute("DELETE FROM readings")  # Clear any existing
    
    # Insert in chunks for performance
    readings_tuples = [(r["well_id"], r["timestamp"], r["water_level"]) for r in all_readings]
    cursor.executemany("""
    INSERT INTO readings (well_id, timestamp, water_level)
    VALUES (?, ?, ?)
    """, readings_tuples)
    
    conn.commit()
    
    # Update latest levels in wells (metadata / view cache if needed)
    # We can fetch the latest reading for each well and print status
    print("Database seeding completed successfully.")
    conn.close()

if __name__ == "__main__":
    generate_historical_data()

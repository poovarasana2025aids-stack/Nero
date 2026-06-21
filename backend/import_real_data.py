import sqlite3
import pandas as pd
import numpy as np
import os
import re
from datetime import datetime, timedelta

# Database and CSV paths
DB_PATH = os.path.join(os.path.dirname(__file__), "aquamind.db")
CSV_PATH = os.path.join(os.path.dirname(__file__), "real_cgwb_data.csv")

STATE_MAP = {
    'TG': 'Telangana',
    'UP': 'Uttar Pradesh',
    'GJ': 'Gujarat',
    'MS': 'Maharashtra',
    'PB': 'Punjab',
    'RJ': 'Rajasthan',
    'MP': 'Madhya Pradesh',
    'KL': 'Kerala',
    'HR': 'Haryana',
    'JK': 'Jammu and Kashmir',
    'AP': 'Andhra Pradesh',
    'OD': 'Odisha',
    'BR': 'Bihar',
    'TN': 'Tamil Nadu',
    'KA': 'Karnataka',
    'WB': 'West Bengal',
    'CG': 'Chhattisgarh',
    'MN': 'Manipur',
    'JH': 'Jharkhand',
    'AR': 'Arunachal Pradesh',
    'TR': 'Tripura',
    'NL': 'Nagaland',
    'ML': 'Meghalaya',
    'HP': 'Himachal Pradesh'
}

def parse_date_column(col_name):
    """Converts columns like 'May 1996' to '1996-05-15 00:00:00' format."""
    months = {
        'Jan': '01', 'Feb': '02', 'Mar': '03', 'Apr': '04',
        'May': '05', 'Jun': '06', 'Jul': '07', 'Aug': '08',
        'Sep': '09', 'Oct': '10', 'Nov': '11', 'Dec': '12'
    }
    match = re.match(r'([A-Za-z]+)\s+(\d{4})', col_name)
    if match:
        m_str, y_str = match.groups()
        m_num = months.get(m_str[:3].capitalize(), '01')
        return f"{y_str}-{m_num}-15 00:00:00"
    return None

def main():
    print("Starting import of real CGWB Groundwater data...")
    if not os.path.exists(CSV_PATH):
        print(f"Error: CSV file not found at {CSV_PATH}")
        return

    # Load CSV using pandas
    print("Loading CSV file...")
    df = pd.read_csv(CSV_PATH)
    
    # Filter rows with valid coordinates
    df = df.dropna(subset=['LAT', 'LON', 'WLCODE'])
    # Filter out 0,0 coordinates or invalid entries
    df = df[(df['LAT'] > 5.0) & (df['LAT'] < 40.0) & (df['LON'] > 60.0) & (df['LON'] < 100.0)]
    
    print(f"Loaded {len(df)} stations with valid coordinates.")
    
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    print("Clearing existing tables...")
    cursor.execute("DELETE FROM readings")
    cursor.execute("DELETE FROM alerts")
    cursor.execute("DELETE FROM thresholds")
    cursor.execute("DELETE FROM inspections")
    cursor.execute("DELETE FROM wells")
    conn.commit()
    
    # Prepare Wells insertion
    wells_list = []
    thresholds_list = []
    
    # We will identify historical reading columns (they start with a month name)
    reading_cols = []
    for col in df.columns:
        if parse_date_column(col) is not None:
            reading_cols.append(col)
            
    print(f"Identified {len(reading_cols)} historical reading columns.")
    
    readings_list = []
    
    print("Processing wells and readings...")
    for idx, row in df.iterrows():
        well_id = str(row['WLCODE']).strip()
        state_code = str(row['STATE']).strip()
        state_name = STATE_MAP.get(state_code, state_code)
        district = str(row['DISTRICT']).strip().title()
        site_type = str(row['SITE_TYPE']).strip() if not pd.isna(row['SITE_TYPE']) else "Well"
        
        # Name formulation
        well_name = f"{district} {site_type} ({well_id})"
        lat = float(row['LAT'])
        lon = float(row['LON'])
        
        wells_list.append((well_id, well_name, lat, lon, district, state_name))
        
        # Set default thresholds: Warning = 6.0m depth, Critical = 8.0m depth
        # Real depths in CGWB are often positive values representing depth below ground level
        # In the existing app, critical warning levels are lower values if water level is measured as height,
        # but in CGWB water level is measured as depth below ground level (meters below ground level - mbgl).
        # Let's map the values directly or set default thresholds
        thresholds_list.append((well_id, 8.0, 10.0))
        
        # Collect historical readings for this well
        for col in reading_cols:
            val = row[col]
            if pd.isna(val) or val == 'NA' or val == 'nan':
                continue
            try:
                water_level = float(val)
                # Check for extreme outlier readings
                if water_level < 0 or water_level > 150:
                    continue
                timestamp = parse_date_column(col)
                if timestamp:
                    readings_list.append((well_id, timestamp, water_level))
            except ValueError:
                continue

    # Insert Wells in batch
    print(f"Inserting {len(wells_list)} real wells...")
    cursor.executemany("""
        INSERT INTO wells (id, name, lat, lon, region, state)
        VALUES (?, ?, ?, ?, ?, ?)
    """, wells_list)
    
    # Insert Thresholds in batch
    print("Inserting thresholds...")
    cursor.executemany("""
        INSERT INTO thresholds (well_id, warning, critical)
        VALUES (?, ?, ?)
    """, thresholds_list)
    
    conn.commit()
    
    # Insert Readings in chunks of 100,000 for memory performance
    print(f"Inserting {len(readings_list)} historical readings...")
    chunk_size = 100000
    for i in range(0, len(readings_list), chunk_size):
        chunk = readings_list[i:i+chunk_size]
        cursor.executemany("""
            INSERT INTO readings (well_id, timestamp, water_level)
            VALUES (?, ?, ?)
        """, chunk)
        conn.commit()
        print(f"  Inserted {min(i+chunk_size, len(readings_list))} / {len(readings_list)} readings...")

    # Recreate the indexes to make sure they are optimized for the new dataset
    print("Recreating database indexes...")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_readings_well_id_timestamp ON readings (well_id, timestamp DESC)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_alerts_well_id_fired_at ON alerts (well_id, fired_at DESC)")
    conn.commit()
    
    conn.close()
    print("Real CGWB Groundwater data import completed successfully!")

if __name__ == "__main__":
    main()

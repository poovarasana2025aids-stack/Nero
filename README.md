# AquaMind AI — Real-Time Groundwater Intelligence Platform

AquaMind AI is a unified, real-time groundwater monitoring, forecasting, and alerting platform designed for Team Nero. It ingests live telemetry data from Deep Water Level Recorder (DWLR) sensors, tracks aquifer patterns across India using an interactive GIS map, forecasts levels 30–90 days ahead using an AI-based trend/seasonality model, and fires automated warning alerts to field officers and communities when levels drop.

---

## ⚡ Tech Stack & Architecture

### Backend & AI
* **FastAPI**: Low-latency web server, REST API endpoints, and WebSocket provider.
* **SQLite / TimescaleDB**: SQLite serves as a self-contained local database engine (zero installation required). A production `docker-compose` setup is configured for TimescaleDB.
* **scikit-learn (Ridge Regression)**: Fast, memory-efficient time-series forecasting utilizing Fourier seasonal transformations (to capture yearly monsoon recharge) and linear trends (to capture depletion).
* **paho-mqtt**: Standard MQTT client to subscribe to sensor arrays.

### Frontend
* **React.js + Vite**: High-performance single page application.
* **Leaflet.js + react-leaflet**: Interactive GIS map centered on India.
* **Recharts**: Advanced data visualization for historical trends, uncertainty bands, and regional averages.
* **Lucide React**: Modern iconography.

---

## 🚀 Running the Project Locally (Without Docker)

Since Docker is not installed on the system, run the project directly using Python and Node.js.

### Prerequisites
* Python 3.10+
* Node.js v18+ & npm

---

### Step 1: Set Up and Seed the Backend

1. Open a terminal in the `backend/` folder:
   ```bash
   cd backend
   ```
2. Create and activate a Python virtual environment:
   ```bash
   python -m venv venv
   # On Windows:
   .\venv\Scripts\activate
   # On Linux/macOS:
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Run the data generator to seed the SQLite database with 365 days of historical data for 50 wells across India:
   ```bash
   python generate_data.py
   ```
5. **(Optional) Import Real India-WRIS CGWB Dataset:**
   To load the actual national groundwater dataset (containing 28,076 monitoring stations and 17.3 million historical records from India-WRIS), run the import script:
   ```bash
   python import_real_data.py
   ```
   *Note: Importing the full dataset will scale the database to ~4GB and create optimized query indexes.*
6. Start the FastAPI backend server:
   ```bash
   python main.py
   ```
   * The API server will run at **`http://localhost:8000`**.
   * Interactive API docs will be available at **`http://localhost:8000/docs`**.
   * The background MQTT listener automatically connects to the public broker `broker.hivemq.com` to receive telemetry.

---

### Step 2: Set Up and Run the Frontend

1. Open a new terminal in the `frontend/` folder:
   ```bash
   cd frontend
   ```
2. Install Node packages (using `--legacy-peer-deps` to ignore React 19 version warnings):
   ```bash
   npm install --legacy-peer-deps
   ```
3. Launch the Vite development server on port 3000:
   ```bash
   npm run dev
   ```
4. Open your browser and navigate to **`http://localhost:3000`**.

---

### Step 3: Run the Telemetry Simulator

The simulator acts as the mock sensor arrays, streaming live groundwater readings to the backend.

1. Open a new terminal and navigate to `backend/` with the virtual environment activated.
2. Run the simulator. By default, it publishes to the public broker `broker.hivemq.com` on topic `aquamind/groundwater/level`:
   ```bash
   python simulator.py
   ```
3. **If your network blocks MQTT port 1883**, run the simulator in **HTTP POST fallback mode**:
   ```bash
   python simulator.py --http
   ```

---

## 🛠️ Testing Alert Scenarios

You can verify the automated alerting and real-time visualization features by forcing the simulator into specific alert modes:

### 1. Mixed Telemetry (Default)
Sends random mixed levels representing normal, critical, or warning levels across random wells:
```bash
python simulator.py --mode mixed --interval 2.0
```

### 2. Force Critical Telemetry
Forces a specific well (e.g. `RJ-01` in Rajasthan) to send dangerously low water levels (below 2.0m). This immediately triggers a **CRITICAL** alert in the backend, records it in the database, pushes a simulated SMS/Email alert, and triggers a flashing red alarm banner in the React frontend:
```bash
python simulator.py --well RJ-01 --mode critical
```

### 3. Force Warnings
Sends readings in the warning range (2.0m to 4.0m):
```bash
python simulator.py --well RJ-01 --mode warning
```

---

## 📡 Docker Production Stack (Optional)

To deploy the full-stack system in a containerized environment with a dedicated **TimescaleDB** instance and a **Redis cache**, run:
```bash
docker-compose up --build
```
* **Frontend**: `http://localhost:3000`
* **FastAPI Backend**: `http://localhost:8000`
* **TimescaleDB**: `localhost:5432` (Username: `postgres`, Password: `aquamind`)
* **Redis**: `localhost:6379`

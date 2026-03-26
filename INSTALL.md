# School Bus Tracking System - Installation Guide

## Quick Start

### Prerequisites
- Node.js 18+ 
- MongoDB 6.0+
- Git

### Installation Steps

1. **Clone and Setup**
```bash
git clone <repository-url>
cd school-bus-tracking
npm run install-all
```

2. **Environment Configuration**
```bash
cp .env.example .env
# Edit .env with your configuration
```

3. **Start Development**
```bash
npm run dev
```

4. **Access the Application**
- Frontend: http://localhost:3001
- Backend API: http://localhost:3000
- Live Tracking: http://localhost:3001/tracking

## Docker Installation

### Using Docker Compose
```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop services
docker-compose down
```

### Services Included
- **MongoDB**: Database (port 27017)
- **Mosquitto**: MQTT Broker (port 1883)
- **Redis**: Cache/Session Storage (port 6379)
- **Backend**: API Server (port 3000)
- **Frontend**: Web App (port 3001)
- **Nginx**: Reverse Proxy (port 80)

## Configuration

### Environment Variables (.env)

```bash
# Server Configuration
PORT=3000
NODE_ENV=development

# Database
MONGODB_URI=mongodb://localhost:27017/school_bus_tracking

# JWT Security
JWT_SECRET=your_super_secret_jwt_key_here
JWT_EXPIRE=7d

# GPS Hardware
GPS_PORT=COM3              # Windows
# GPS_PORT=/dev/ttyUSB0    # Linux
GPS_BAUD_RATE=9600

# MQTT (for IoT devices)
MQTT_BROKER_URL=mqtt://localhost:1883

# Map Services
MAPBOX_ACCESS_TOKEN=your_mapbox_token
GOOGLE_MAPS_API_KEY=your_google_maps_key

# Notifications (Optional)
TWILIO_ACCOUNT_SID=your_twilio_sid
TWILIO_AUTH_TOKEN=your_twilio_token
```

### Database Setup

#### MongoDB Local
```bash
# Start MongoDB
mongod --dbpath /path/to/your/db

# Create database and user
mongo
use school_bus_tracking
db.createUser({
  user: "admin",
  pwd: "password",
  roles: ["readWrite", "dbAdmin"]
})
```

#### MongoDB Atlas (Cloud)
1. Create account at https://www.mongodb.com/atlas
2. Create free cluster
3. Get connection string
4. Update MONGODB_URI in .env

## Hardware Setup

### GPS Module Connection

#### USB Connection (Windows)
1. Connect GPS module via USB
2. Find COM port in Device Manager
3. Update GPS_PORT in .env

#### Serial Connection (Linux/Raspberry Pi)
```bash
# Connect GPS to GPIO pins
# TX → GPIO 15 (RX)
# RX → GPIO 14 (TX)
# GND → GND
# VCC → 3.3V or 5V

# Set permissions
sudo usermod -a -G dialout $USER
sudo chmod 666 /dev/ttyUSB0
```

#### Supported GPS Modules
- **SIM808**: GPS + GSM (recommended)
- **SIM908**: GPS + GSM + Bluetooth
- **NEO-6M**: GPS only
- Any NMEA 0183 compatible device

### Testing GPS Connection
```bash
# Test serial communication (Linux)
sudo cat /dev/ttyUSB0

# Test with screen
screen /dev/ttyUSB0 9600

# Test NMEA data
# You should see sentences like:
# $GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47
```

## Initial Setup

### 1. Create Admin User
```bash
# Register via API
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "email": "admin@school.com",
    "password": "admin123",
    "firstName": "System",
    "lastName": "Administrator",
    "phone": "+1234567890",
    "role": "admin"
  }'
```

### 2. Create Sample Data
```bash
# Create sample route
curl -X POST http://localhost:3000/api/routes \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Morning Route 1",
    "description": "Downtown to School",
    "stops": [
      {
        "name": "School",
        "location": { "latitude": 40.7128, "longitude": -74.0060 },
        "estimatedTime": 0,
        "order": 0
      },
      {
        "name": "Stop 1",
        "location": { "latitude": 40.7138, "longitude": -74.0070 },
        "estimatedTime": 5,
        "order": 1
      }
    ],
    "school": {
      "name": "Demo School",
      "location": { "latitude": 40.7128, "longitude": -74.0060 }
    }
  }'

# Create sample bus
curl -X POST http://localhost:3000/api/buses \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "busNumber": "BUS001",
    "plateNumber": "ABC123",
    "routeId": "ROUTE_ID",
    "driverId": "DRIVER_ID",
    "gpsDeviceId": "GPS001",
    "capacity": 50
  }'
```

### 3. Test GPS Data
```bash
# Send test GPS data
curl -X POST http://localhost:3000/api/gps/data \
  -H "Content-Type: application/json" \
  -d '{
    "deviceId": "GPS001",
    "latitude": 40.7128,
    "longitude": -74.0060,
    "speed": 25.5,
    "heading": 90,
    "timestamp": "2023-12-01T10:00:00Z"
  }'
```

## Demo Accounts

After installation, use these demo accounts:

| Role | Email | Password | Access |
|------|-------|----------|--------|
| Admin | admin@school.com | admin123 | Full system access |
| Driver | driver@school.com | driver123 | View assigned routes |
| Parent | parent@school.com | parent123 | Track children's buses |
| Staff | staff@school.com | staff123 | View reports and data |

## Troubleshooting

### Common Issues

#### 1. Port Already in Use
```bash
# Find process using port
netstat -tulpn | grep :3000
# or
lsof -i :3000

# Kill process
sudo kill -9 <PID>
```

#### 2. MongoDB Connection Failed
```bash
# Check MongoDB status
sudo systemctl status mongod

# Start MongoDB
sudo systemctl start mongod

# Check logs
sudo tail -f /var/log/mongodb/mongod.log
```

#### 3. GPS Device Not Found
```bash
# List USB devices
lsusb

# List serial ports
ls /dev/ttyUSB*
# or
dmesg | grep tty

# Test serial port
sudo picocom -b 9600 /dev/ttyUSB0
```

#### 4. Frontend Not Loading
```bash
# Check Node.js version
node --version  # Should be 18+

# Clear npm cache
npm cache clean --force

# Reinstall dependencies
rm -rf node_modules package-lock.json
npm install
```

#### 5. Socket.io Connection Issues
```bash
# Check backend logs
npm run server

# Verify CORS settings
# Check that CLIENT_URL matches frontend URL
```

### Development Tips

#### Hot Reload
```bash
# Backend with nodemon
npm run server

# Frontend with hot reload
npm run client

# Both together
npm run dev
```

#### Debug Mode
```bash
# Enable debug logging
DEBUG=* npm run dev

# MongoDB debug
DEBUG=mongodb npm run dev
```

#### Testing GPS Data
Use the included GPS simulator:
```bash
# Start simulator
node scripts/gps-simulator.js

# This will send fake GPS data every 5 seconds
```

## Production Deployment

### Environment Setup
```bash
# Set production environment
export NODE_ENV=production

# Use PM2 for process management
npm install -g pm2
pm2 start server/index.js --name "bus-tracker"

# Configure Nginx reverse proxy
# See nginx.conf for configuration
```

### Security Checklist
- [ ] Change default passwords
- [ ] Set up SSL/TLS certificates
- [ ] Configure firewall rules
- [ ] Enable rate limiting
- [ ] Set up monitoring and alerts
- [ ] Regular backups
- [ ] Security updates

### Monitoring
```bash
# Check system status
pm2 status
pm2 logs

# Monitor resources
htop
df -h
free -h
```

## Support

### Documentation
- API Documentation: http://localhost:3000/api-docs
- Hardware Guide: HARDWARE_SETUP.md
- System Architecture: README.md

### Community
- GitHub Issues: Report bugs and request features
- Discussion Board: Get help from community
- Email Support: support@bustracker.com

### Updates
```bash
# Check for updates
git pull origin main

# Update dependencies
npm update

# Restart services
pm2 restart all
```

---

**System Requirements:**
- **Minimum**: 2GB RAM, 20GB storage, 1 CPU core
- **Recommended**: 4GB RAM, 50GB storage, 2 CPU cores
- **Database**: MongoDB 6.0+ (or MongoDB Atlas)
- **Network**: Stable internet connection for GPS devices

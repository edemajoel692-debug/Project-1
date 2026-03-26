const express = require('express');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const { logger } = require('../config/database');

const router = express.Router();

// Receive GPS data from hardware devices
router.post('/data', async (req, res) => {
  try {
    const {
      deviceId,
      latitude,
      longitude,
      speed,
      heading,
      accuracy,
      timestamp,
      altitude,
      satellites
    } = req.body;

    if (!deviceId || !latitude || !longitude) {
      return res.status(400).json({
        error: 'Device ID, latitude, and longitude are required'
      });
    }

    // Validate coordinates
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({
        error: 'Invalid coordinates'
      });
    }

    // Find bus by GPS device ID
    const bus = await Bus.findOne({ gpsDeviceId: deviceId });
    if (!bus) {
      logger.warn(`GPS data received for unknown device: ${deviceId}`);
      return res.status(404).json({
        error: 'Device not registered in system'
      });
    }

    // Update bus location
    const locationData = {
      latitude: parseFloat(latitude),
      longitude: parseFloat(longitude),
      timestamp: timestamp ? new Date(timestamp) : new Date(),
      speed: speed ? parseFloat(speed) : 0,
      heading: heading ? parseFloat(heading) : 0,
      accuracy: accuracy ? parseFloat(accuracy) : undefined
    };

    await bus.updateLocation(locationData);

    // Emit real-time update to clients
    const io = req.app.get('io');
    io.to(`bus_${bus._id}`).emit('bus_location_update', {
      busId: bus._id,
      busNumber: bus.busNumber,
      deviceId,
      location: locationData,
      timestamp: new Date()
    });

    // Check proximity to stops
    await checkStopProximity(bus, locationData, io);

    logger.info(`GPS data processed for bus ${bus.busNumber}: ${latitude}, ${longitude}`);

    res.json({
      message: 'GPS data received successfully',
      busId: bus._id,
      busNumber: bus.busNumber,
      location: locationData
    });

  } catch (error) {
    logger.error('Error processing GPS data:', error);
    res.status(500).json({
      error: 'Failed to process GPS data',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Receive NMEA data from GPS devices
router.post('/nmea', async (req, res) => {
  try {
    const { deviceId, sentences } = req.body;

    if (!deviceId || !sentences || !Array.isArray(sentences)) {
      return res.status(400).json({
        error: 'Device ID and NMEA sentences array are required'
      });
    }

    let locationData = null;
    let processedSentences = 0;

    for (const sentence of sentences) {
      if (typeof sentence !== 'string') continue;

      const parsed = parseNMEASentence(sentence);
      if (parsed && parsed.latitude && parsed.longitude) {
        locationData = {
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          timestamp: parsed.timestamp || new Date(),
          speed: parsed.speed || 0,
          heading: parsed.heading || 0,
          accuracy: parsed.accuracy
        };
        processedSentences++;
      }
    }

    if (!locationData) {
      return res.status(400).json({
        error: 'No valid location data found in NMEA sentences'
      });
    }

    // Find and update bus
    const bus = await Bus.findOne({ gpsDeviceId: deviceId });
    if (!bus) {
      return res.status(404).json({
        error: 'Device not registered in system'
      });
    }

    await bus.updateLocation(locationData);

    // Emit real-time update
    const io = req.app.get('io');
    io.to(`bus_${bus._id}`).emit('bus_location_update', {
      busId: bus._id,
      busNumber: bus.busNumber,
      deviceId,
      location: locationData,
      timestamp: new Date()
    });

    // Check proximity to stops
    await checkStopProximity(bus, locationData, io);

    logger.info(`NMEA data processed for bus ${bus.busNumber}: ${processedSentences} sentences`);

    res.json({
      message: 'NMEA data processed successfully',
      processedSentences,
      location: locationData
    });

  } catch (error) {
    logger.error('Error processing NMEA data:', error);
    res.status(500).json({
      error: 'Failed to process NMEA data',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get live location for specific bus
router.get('/live/:busId', async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.busId)
      .populate('routeId', 'name stops')
      .select('busNumber currentLocation lastLocationUpdate status');

    if (!bus) {
      return res.status(404).json({
        error: 'Bus not found'
      });
    }

    const response = {
      busId: bus._id,
      busNumber: bus.busNumber,
      status: bus.status,
      location: bus.currentLocation,
      lastLocationUpdate: bus.lastLocationUpdate,
      route: bus.routeId ? {
        id: bus.routeId._id,
        name: bus.routeId.name,
        stops: bus.routeId.stops
      } : null
    };

    // Calculate next stop if bus is on route
    if (bus.currentLocation && bus.routeId) {
      const nextStop = await findNextStop(bus, bus.routeId);
      if (nextStop) {
        response.nextStop = nextStop;
        response.eta = calculateETA(bus.currentLocation, nextStop.location, bus.currentLocation.speed || 0);
      }
    }

    res.json(response);

  } catch (error) {
    logger.error('Error fetching live location:', error);
    res.status(500).json({
      error: 'Failed to fetch live location',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get all buses with current locations
router.get('/locations', async (req, res) => {
  try {
    const { status = 'active', routeId } = req.query;

    const query = { 
      currentLocation: { $ne: null },
      status 
    };
    
    if (routeId) query.routeId = routeId;

    const buses = await Bus.find(query)
      .populate('routeId', 'name')
      .populate('driverId', 'firstName lastName')
      .select('busNumber currentLocation lastLocationUpdate status routeId driverId')
      .sort({ lastLocationUpdate: -1 });

    const locations = buses.map(bus => ({
      busId: bus._id,
      busNumber: bus.busNumber,
      status: bus.status,
      location: bus.currentLocation,
      lastLocationUpdate: bus.lastLocationUpdate,
      route: bus.routeId ? {
        id: bus.routeId._id,
        name: bus.routeId.name
      } : null,
      driver: bus.driverId ? {
        name: `${bus.driverId.firstName} ${bus.driverId.lastName}`
      } : null
    }));

    res.json({ locations });

  } catch (error) {
    logger.error('Error fetching all locations:', error);
    res.status(500).json({
      error: 'Failed to fetch locations',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Send command to GPS device
router.post('/command/:deviceId', async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { command, parameters } = req.body;

    if (!command) {
      return res.status(400).json({
        error: 'Command is required'
      });
    }

    const bus = await Bus.findOne({ gpsDeviceId: deviceId });
    if (!bus) {
      return res.status(404).json({
        error: 'Device not found'
      });
    }

    // Send command via MQTT
    const io = req.app.get('io');
    const commandData = {
      deviceId,
      command,
      parameters: parameters || {},
      timestamp: new Date(),
      busId: bus._id
    };

    // Emit to MQTT handler (would need to implement this)
    io.emit('send_device_command', commandData);

    logger.info(`Command sent to device ${deviceId}: ${command}`);

    res.json({
      message: 'Command sent successfully',
      command: commandData
    });

  } catch (error) {
    logger.error('Error sending command:', error);
    res.status(500).json({
      error: 'Failed to send command',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get device status
router.get('/status/:deviceId', async (req, res) => {
  try {
    const { deviceId } = req.params;

    const bus = await Bus.findOne({ gpsDeviceId: deviceId })
      .select('busNumber status lastLocationUpdate currentLocation');

    if (!bus) {
      return res.status(404).json({
        error: 'Device not found'
      });
    }

    const now = new Date();
    const lastUpdate = bus.lastLocationUpdate || bus.createdAt;
    const timeSinceLastUpdate = now - lastUpdate;
    const isOnline = timeSinceLastUpdate < 5 * 60 * 1000; // 5 minutes

    const status = {
      deviceId,
      busId: bus._id,
      busNumber: bus.busNumber,
      busStatus: bus.status,
      isOnline,
      lastLocationUpdate: bus.lastLocationUpdate,
      currentLocation: bus.currentLocation,
      timeSinceLastUpdate: {
        milliseconds: timeSinceLastUpdate,
        seconds: Math.floor(timeSinceLastUpdate / 1000),
        minutes: Math.floor(timeSinceLastUpdate / (1000 * 60))
      },
      signalStrength: 'good', // Would come from actual device data
      batteryLevel: 85 // Would come from actual device data
    };

    res.json({ status });

  } catch (error) {
    logger.error('Error fetching device status:', error);
    res.status(500).json({
      error: 'Failed to fetch device status',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Helper functions

function parseNMEASentence(sentence) {
  const parts = sentence.split(',');
  
  if (sentence.startsWith('$GPGGA')) {
    return {
      type: 'GPGGA',
      time: parts[1],
      latitude: parseCoordinate(parts[2], parts[3]),
      longitude: parseCoordinate(parts[4], parts[5]),
      fixQuality: parseInt(parts[6]),
      satellites: parseInt(parts[7]),
      hdop: parseFloat(parts[8]),
      altitude: parseFloat(parts[9]),
      timestamp: new Date()
    };
  } else if (sentence.startsWith('$GPRMC')) {
    return {
      type: 'GPRMC',
      time: parts[1],
      status: parts[2],
      latitude: parseCoordinate(parts[3], parts[4]),
      longitude: parseCoordinate(parts[5], parts[6]),
      speed: parseFloat(parts[7]) * 1.852, // Convert knots to km/h
      heading: parseFloat(parts[8]),
      date: parts[9],
      timestamp: new Date()
    };
  }
  
  return null;
}

function parseCoordinate(coord, direction) {
  if (!coord || !direction) return null;
  
  const degrees = parseFloat(coord.substring(0, coord.length - 2));
  const minutes = parseFloat(coord.substring(coord.length - 2));
  const decimal = degrees + minutes / 60;
  
  return direction === 'S' || direction === 'W' ? -decimal : decimal;
}

async function checkStopProximity(bus, locationData, io) {
  try {
    if (!bus.routeId) return;

    const route = await Route.findById(bus.routeId);
    if (!route) return;

    for (const stop of route.stops) {
      const distance = calculateDistance(
        locationData.latitude,
        locationData.longitude,
        stop.location.latitude,
        stop.location.longitude
      );

      if (distance <= (stop.radius || 100)) {
        const arrivalKey = `arrival_${stop._id}`;
        const lastArrival = bus.lastArrivals && bus.lastArrivals[arrivalKey];
        const now = Date.now();
        
        if (!lastArrival || (now - lastArrival) > 5 * 60 * 1000) {
          io.emit('bus_stop_arrival', {
            busId: bus._id,
            busNumber: bus.busNumber,
            stopId: stop._id,
            stopName: stop.name,
            timestamp: new Date()
          });

          if (!bus.lastArrivals) bus.lastArrivals = {};
          bus.lastArrivals[arrivalKey] = now;
          await bus.save();

          logger.info(`Bus ${bus.busNumber} arrived at stop: ${stop.name}`);
        }
      }
    }
  } catch (error) {
    logger.error('Error checking stop proximity:', error);
  }
}

async function findNextStop(bus, route) {
  if (!bus.currentLocation || !route.stops || route.stops.length === 0) {
    return null;
  }

  let closestStop = null;
  let closestDistance = Infinity;

  for (const stop of route.stops) {
    const distance = calculateDistance(
      bus.currentLocation.latitude,
      bus.currentLocation.longitude,
      stop.location.latitude,
      stop.location.longitude
    );

    if (distance < closestDistance) {
      closestDistance = distance;
      closestStop = stop;
    }
  }

  return closestStop;
}

function calculateETA(currentLocation, stopLocation, currentSpeed) {
  if (!currentSpeed || currentSpeed < 1) {
    return null; // Can't calculate ETA if bus is not moving
  }

  const distance = calculateDistance(
    currentLocation.latitude,
    currentLocation.longitude,
    stopLocation.latitude,
    stopLocation.longitude
  );

  const timeInHours = distance / currentSpeed;
  const timeInMinutes = Math.round(timeInHours * 60);

  return timeInMinutes;
}

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of the Earth in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c; // Distance in km
}

module.exports = router;

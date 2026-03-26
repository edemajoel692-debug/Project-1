const express = require('express');
const jwt = require('jsonwebtoken');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const User = require('../models/User');
const { logger } = require('../config/database');

const router = express.Router();

// Authentication middleware
const authenticateToken = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  
  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Invalid token' });
  }
};

// Permission check middleware
const checkPermission = (permission) => {
  return async (req, res, next) => {
    try {
      const user = await User.findById(req.userId);
      if (!user || !user.permissions.includes(permission)) {
        return res.status(403).json({ error: 'Insufficient permissions' });
      }
      next();
    } catch (error) {
      return res.status(500).json({ error: 'Permission check failed' });
    }
  };
};

// Get all buses
router.get('/', authenticateToken, async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      status,
      routeId,
      search
    } = req.query;

    const query = {};
    
    if (status) query.status = status;
    if (routeId) query.routeId = routeId;
    if (search) {
      query.$or = [
        { busNumber: { $regex: search, $options: 'i' } },
        { plateNumber: { $regex: search, $options: 'i' } }
      ];
    }

    const buses = await Bus.find(query)
      .populate('routeId', 'name description')
      .populate('driverId', 'firstName lastName email phone')
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .sort({ updatedAt: -1 });

    const total = await Bus.countDocuments(query);

    res.json({
      buses,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / limit),
        total
      }
    });

  } catch (error) {
    logger.error('Error fetching buses:', error);
    res.status(500).json({
      error: 'Failed to fetch buses',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get bus by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id)
      .populate('routeId')
      .populate('driverId', 'firstName lastName email phone');

    if (!bus) {
      return res.status(404).json({ error: 'Bus not found' });
    }

    res.json({ bus });

  } catch (error) {
    logger.error('Error fetching bus:', error);
    res.status(500).json({
      error: 'Failed to fetch bus',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Create new bus
router.post('/', authenticateToken, checkPermission('manage_buses'), async (req, res) => {
  try {
    const {
      busNumber,
      plateNumber,
      routeId,
      driverId,
      gpsDeviceId,
      capacity,
      features = []
    } = req.body;

    // Validate required fields
    if (!busNumber || !plateNumber || !routeId || !driverId || !gpsDeviceId || !capacity) {
      return res.status(400).json({
        error: 'All required fields must be provided'
      });
    }

    // Check if bus number or plate number already exists
    const existingBus = await Bus.findOne({
      $or: [{ busNumber }, { plateNumber }, { gpsDeviceId }]
    });

    if (existingBus) {
      return res.status(400).json({
        error: 'Bus number, plate number, or GPS device ID already exists'
      });
    }

    // Verify route exists
    const route = await Route.findById(routeId);
    if (!route) {
      return res.status(400).json({
        error: 'Invalid route ID'
      });
    }

    // Verify driver exists
    const driver = await User.findById(driverId);
    if (!driver || driver.role !== 'driver') {
      return res.status(400).json({
        error: 'Invalid driver ID or user is not a driver'
      });
    }

    // Create new bus
    const bus = new Bus({
      busNumber,
      plateNumber,
      routeId,
      driverId,
      gpsDeviceId,
      capacity,
      features
    });

    await bus.save();

    // Populate references for response
    await bus.populate('routeId', 'name description');
    await bus.populate('driverId', 'firstName lastName email phone');

    logger.info(`New bus created: ${bus.busNumber} by user ${req.userId}`);

    res.status(201).json({
      message: 'Bus created successfully',
      bus
    });

  } catch (error) {
    logger.error('Error creating bus:', error);
    res.status(500).json({
      error: 'Failed to create bus',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Update bus
router.put('/:id', authenticateToken, checkPermission('manage_buses'), async (req, res) => {
  try {
    const {
      busNumber,
      plateNumber,
      routeId,
      driverId,
      capacity,
      status,
      features,
      fuelLevel,
      odometer,
      maintenanceSchedule
    } = req.body;

    const bus = await Bus.findById(req.params.id);
    if (!bus) {
      return res.status(404).json({ error: 'Bus not found' });
    }

    // Check for duplicates if updating unique fields
    if (busNumber && busNumber !== bus.busNumber) {
      const existingBus = await Bus.findOne({ busNumber });
      if (existingBus) {
        return res.status(400).json({
          error: 'Bus number already exists'
        });
      }
      bus.busNumber = busNumber;
    }

    if (plateNumber && plateNumber !== bus.plateNumber) {
      const existingBus = await Bus.findOne({ plateNumber });
      if (existingBus) {
        return res.status(400).json({
          error: 'Plate number already exists'
        });
      }
      bus.plateNumber = plateNumber;
    }

    // Validate route if provided
    if (routeId) {
      const route = await Route.findById(routeId);
      if (!route) {
        return res.status(400).json({
          error: 'Invalid route ID'
        });
      }
      bus.routeId = routeId;
    }

    // Validate driver if provided
    if (driverId) {
      const driver = await User.findById(driverId);
      if (!driver || driver.role !== 'driver') {
        return res.status(400).json({
          error: 'Invalid driver ID or user is not a driver'
        });
      }
      bus.driverId = driverId;
    }

    // Update other fields
    if (capacity) bus.capacity = capacity;
    if (status) bus.status = status;
    if (features) bus.features = features;
    if (fuelLevel !== undefined) bus.fuelLevel = fuelLevel;
    if (odometer !== undefined) bus.odometer = odometer;
    if (maintenanceSchedule) bus.maintenanceSchedule = { ...bus.maintenanceSchedule, ...maintenanceSchedule };

    await bus.save();

    // Populate references for response
    await bus.populate('routeId', 'name description');
    await bus.populate('driverId', 'firstName lastName email phone');

    logger.info(`Bus updated: ${bus.busNumber} by user ${req.userId}`);

    res.json({
      message: 'Bus updated successfully',
      bus
    });

  } catch (error) {
    logger.error('Error updating bus:', error);
    res.status(500).json({
      error: 'Failed to update bus',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Delete bus
router.delete('/:id', authenticateToken, checkPermission('manage_buses'), async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id);
    if (!bus) {
      return res.status(404).json({ error: 'Bus not found' });
    }

    // Check if bus is currently active
    if (bus.status === 'active') {
      return res.status(400).json({
        error: 'Cannot delete active bus. Please deactivate it first.'
      });
    }

    await Bus.findByIdAndDelete(req.params.id);

    logger.info(`Bus deleted: ${bus.busNumber} by user ${req.userId}`);

    res.json({
      message: 'Bus deleted successfully'
    });

  } catch (error) {
    logger.error('Error deleting bus:', error);
    res.status(500).json({
      error: 'Failed to delete bus',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Update bus location (for GPS devices)
router.post('/:id/location', async (req, res) => {
  try {
    const { latitude, longitude, speed, heading, accuracy, timestamp } = req.body;

    if (!latitude || !longitude) {
      return res.status(400).json({
        error: 'Latitude and longitude are required'
      });
    }

    const bus = await Bus.findById(req.params.id);
    if (!bus) {
      return res.status(404).json({ error: 'Bus not found' });
    }

    const locationData = {
      latitude,
      longitude,
      timestamp: timestamp || new Date(),
      speed: speed || 0,
      heading: heading || 0,
      accuracy
    };

    await bus.updateLocation(locationData);

    // Emit real-time update to clients
    const io = req.app.get('io');
    io.to(`bus_${bus._id}`).emit('bus_location_update', {
      busId: bus._id,
      busNumber: bus.busNumber,
      location: locationData,
      timestamp: new Date()
    });

    res.json({
      message: 'Location updated successfully',
      location: locationData
    });

  } catch (error) {
    logger.error('Error updating bus location:', error);
    res.status(500).json({
      error: 'Failed to update location',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get bus current location
router.get('/:id/location', authenticateToken, async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id).select('currentLocation lastLocationUpdate status');

    if (!bus) {
      return res.status(404).json({ error: 'Bus not found' });
    }

    res.json({
      busId: bus._id,
      location: bus.currentLocation,
      lastLocationUpdate: bus.lastLocationUpdate,
      status: bus.status
    });

  } catch (error) {
    logger.error('Error fetching bus location:', error);
    res.status(500).json({
      error: 'Failed to fetch location',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get buses by route
router.get('/route/:routeId', authenticateToken, async (req, res) => {
  try {
    const buses = await Bus.find({ routeId: req.params.routeId })
      .populate('driverId', 'firstName lastName email phone')
      .sort({ busNumber: 1 });

    res.json({ buses });

  } catch (error) {
    logger.error('Error fetching buses by route:', error);
    res.status(500).json({
      error: 'Failed to fetch buses by route',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get buses by driver
router.get('/driver/:driverId', authenticateToken, async (req, res) => {
  try {
    const buses = await Bus.find({ driverId: req.params.driverId })
      .populate('routeId', 'name description')
      .sort({ busNumber: 1 });

    res.json({ buses });

  } catch (error) {
    logger.error('Error fetching buses by driver:', error);
    res.status(500).json({
      error: 'Failed to fetch buses by driver',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get bus statistics
router.get('/stats/overview', authenticateToken, checkPermission('view_reports'), async (req, res) => {
  try {
    const stats = await Bus.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalCapacity: { $sum: '$capacity' }
        }
      }
    ]);

    const totalBuses = await Bus.countDocuments();
    const activeBuses = await Bus.countDocuments({ status: 'active' });
    const busesWithLocation = await Bus.countDocuments({ currentLocation: { $ne: null } });

    res.json({
      totalBuses,
      activeBuses,
      busesWithLocation,
      statusBreakdown: stats,
      locationCoverage: totalBuses > 0 ? (busesWithLocation / totalBuses * 100).toFixed(1) : 0
    });

  } catch (error) {
    logger.error('Error fetching bus statistics:', error);
    res.status(500).json({
      error: 'Failed to fetch statistics',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

module.exports = router;

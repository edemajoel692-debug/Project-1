const express = require('express');
const jwt = require('jsonwebtoken');
const Route = require('../models/Route');
const Bus = require('../models/Bus');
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

// Get all routes
router.get('/', authenticateToken, async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      status,
      school,
      search
    } = req.query;

    const query = {};
    
    if (status) query.status = status;
    if (school) query['school.name'] = new RegExp(school, 'i');
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { 'school.name': { $regex: search, $options: 'i' } }
      ];
    }

    const routes = await Route.find(query)
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .sort({ updatedAt: -1 });

    const total = await Route.countDocuments(query);

    res.json({
      routes,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / limit),
        total
      }
    });

  } catch (error) {
    logger.error('Error fetching routes:', error);
    res.status(500).json({
      error: 'Failed to fetch routes',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get route by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);

    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    // Get buses assigned to this route
    const buses = await Bus.find({ routeId: req.params.id })
      .populate('driverId', 'firstName lastName email phone')
      .select('busNumber plateNumber status currentLocation driverId');

    res.json({ 
      route,
      buses 
    });

  } catch (error) {
    logger.error('Error fetching route:', error);
    res.status(500).json({
      error: 'Failed to fetch route',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Create new route
router.post('/', authenticateToken, checkPermission('manage_routes'), async (req, res) => {
  try {
    const {
      name,
      description,
      stops,
      school,
      schedule,
      priority = 'medium'
    } = req.body;

    // Validate required fields
    if (!name || !stops || !Array.isArray(stops) || stops.length === 0 || !school) {
      return res.status(400).json({
        error: 'Name, stops array, and school information are required'
      });
    }

    // Validate stops structure
    for (const stop of stops) {
      if (!stop.name || !stop.location || !stop.location.latitude || !stop.location.longitude) {
        return res.status(400).json({
          error: 'Each stop must have a name and valid location coordinates'
        });
      }
    }

    // Calculate total distance
    let totalDistance = 0;
    for (let i = 0; i < stops.length - 1; i++) {
      const stop1 = stops[i];
      const stop2 = stops[i + 1];
      totalDistance += calculateDistance(
        stop1.location.latitude,
        stop1.location.longitude,
        stop2.location.latitude,
        stop2.location.longitude
      );
    }

    // Calculate estimated duration (assuming average speed of 30 km/h)
    const estimatedDuration = Math.round((totalDistance / 30) * 60); // in minutes

    // Create new route
    const route = new Route({
      name,
      description,
      stops: stops.map((stop, index) => ({
        ...stop,
        order: index,
        radius: stop.radius || 100
      })),
      totalDistance,
      estimatedDuration,
      school,
      schedule: schedule || {
        weekdays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
        startTime: '07:00',
        endTime: '17:00',
        tripType: 'both'
      },
      priority
    });

    await route.save();

    logger.info(`New route created: ${route.name} by user ${req.userId}`);

    res.status(201).json({
      message: 'Route created successfully',
      route
    });

  } catch (error) {
    logger.error('Error creating route:', error);
    res.status(500).json({
      error: 'Failed to create route',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Update route
router.put('/:id', authenticateToken, checkPermission('manage_routes'), async (req, res) => {
  try {
    const {
      name,
      description,
      stops,
      school,
      schedule,
      status,
      priority,
      restrictions
    } = req.body;

    const route = await Route.findById(req.params.id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    // Update fields
    if (name) route.name = name;
    if (description !== undefined) route.description = description;
    if (school) route.school = { ...route.school, ...school };
    if (schedule) route.schedule = { ...route.schedule, ...schedule };
    if (status) route.status = status;
    if (priority) route.priority = priority;
    if (restrictions) route.restrictions = { ...route.restrictions, ...restrictions };

    // Update stops if provided
    if (stops && Array.isArray(stops)) {
      // Validate stops structure
      for (const stop of stops) {
        if (!stop.name || !stop.location || !stop.location.latitude || !stop.location.longitude) {
          return res.status(400).json({
            error: 'Each stop must have a name and valid location coordinates'
          });
        }
      }

      // Recalculate distance and duration
      let totalDistance = 0;
      for (let i = 0; i < stops.length - 1; i++) {
        const stop1 = stops[i];
        const stop2 = stops[i + 1];
        totalDistance += calculateDistance(
          stop1.location.latitude,
          stop1.location.longitude,
          stop2.location.latitude,
          stop2.location.longitude
        );
      }

      route.stops = stops.map((stop, index) => ({
        ...stop,
        order: index,
        radius: stop.radius || 100
      }));
      route.totalDistance = totalDistance;
      route.estimatedDuration = Math.round((totalDistance / 30) * 60);
    }

    await route.save();

    logger.info(`Route updated: ${route.name} by user ${req.userId}`);

    res.json({
      message: 'Route updated successfully',
      route
    });

  } catch (error) {
    logger.error('Error updating route:', error);
    res.status(500).json({
      error: 'Failed to update route',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Delete route
router.delete('/:id', authenticateToken, checkPermission('manage_routes'), async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    // Check if there are buses assigned to this route
    const busesCount = await Bus.countDocuments({ routeId: req.params.id });
    if (busesCount > 0) {
      return res.status(400).json({
        error: 'Cannot delete route with assigned buses. Please reassign buses first.'
      });
    }

    await Route.findByIdAndDelete(req.params.id);

    logger.info(`Route deleted: ${route.name} by user ${req.userId}`);

    res.json({
      message: 'Route deleted successfully'
    });

  } catch (error) {
    logger.error('Error deleting route:', error);
    res.status(500).json({
      error: 'Failed to delete route',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get route stops
router.get('/:id/stops', authenticateToken, async (req, res) => {
  try {
    const route = await Route.findById(req.params.id).select('stops');

    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    res.json({ stops: route.stops });

  } catch (error) {
    logger.error('Error fetching route stops:', error);
    res.status(500).json({
      error: 'Failed to fetch stops',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Add stop to route
router.post('/:id/stops', authenticateToken, checkPermission('manage_routes'), async (req, res) => {
  try {
    const { name, location, estimatedTime, radius = 100 } = req.body;

    if (!name || !location || !location.latitude || !location.longitude) {
      return res.status(400).json({
        error: 'Stop name and location are required'
      });
    }

    const route = await Route.findById(req.params.id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    const newStop = {
      name,
      location,
      estimatedTime,
      radius,
      order: route.stops.length
    };

    route.stops.push(newStop);

    // Recalculate total distance
    let totalDistance = 0;
    for (let i = 0; i < route.stops.length - 1; i++) {
      const stop1 = route.stops[i];
      const stop2 = route.stops[i + 1];
      totalDistance += calculateDistance(
        stop1.location.latitude,
        stop1.location.longitude,
        stop2.location.latitude,
        stop2.location.longitude
      );
    }

    route.totalDistance = totalDistance;
    route.estimatedDuration = Math.round((totalDistance / 30) * 60);

    await route.save();

    logger.info(`Stop added to route ${route.name}: ${name} by user ${req.userId}`);

    res.status(201).json({
      message: 'Stop added successfully',
      stop: newStop
    });

  } catch (error) {
    logger.error('Error adding stop to route:', error);
    res.status(500).json({
      error: 'Failed to add stop',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Remove stop from route
router.delete('/:id/stops/:stopIndex', authenticateToken, checkPermission('manage_routes'), async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    const stopIndex = parseInt(req.params.stopIndex);
    if (stopIndex < 0 || stopIndex >= route.stops.length) {
      return res.status(400).json({ error: 'Invalid stop index' });
    }

    const removedStop = route.stops[stopIndex];
    route.stops.splice(stopIndex, 1);

    // Reorder remaining stops
    route.stops.forEach((stop, index) => {
      stop.order = index;
    });

    // Recalculate total distance
    let totalDistance = 0;
    for (let i = 0; i < route.stops.length - 1; i++) {
      const stop1 = route.stops[i];
      const stop2 = route.stops[i + 1];
      totalDistance += calculateDistance(
        stop1.location.latitude,
        stop1.location.longitude,
        stop2.location.latitude,
        stop2.location.longitude
      );
    }

    route.totalDistance = totalDistance;
    route.estimatedDuration = Math.round((totalDistance / 30) * 60);

    await route.save();

    logger.info(`Stop removed from route ${route.name}: ${removedStop.name} by user ${req.userId}`);

    res.json({
      message: 'Stop removed successfully'
    });

  } catch (error) {
    logger.error('Error removing stop from route:', error);
    res.status(500).json({
      error: 'Failed to remove stop',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get routes by school
router.get('/school/:schoolName', authenticateToken, async (req, res) => {
  try {
    const routes = await Route.find({ 
      'school.name': new RegExp(req.params.schoolName, 'i'),
      status: 'active'
    }).sort({ name: 1 });

    res.json({ routes });

  } catch (error) {
    logger.error('Error fetching routes by school:', error);
    res.status(500).json({
      error: 'Failed to fetch routes by school',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get route statistics
router.get('/stats/overview', authenticateToken, checkPermission('view_reports'), async (req, res) => {
  try {
    const stats = await Route.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalDistance: { $sum: '$totalDistance' },
          avgDistance: { $avg: '$totalDistance' }
        }
      }
    ]);

    const totalRoutes = await Route.countDocuments();
    const activeRoutes = await Route.countDocuments({ status: 'active' });
    const totalStops = await Route.aggregate([
      { $match: { status: 'active' } },
      { $project: { stopCount: { $size: '$stops' } } },
      { $group: { _id: null, totalStops: { $sum: '$stopCount' } } }
    ]);

    res.json({
      totalRoutes,
      activeRoutes,
      totalStops: totalStops.length > 0 ? totalStops[0].totalStops : 0,
      statusBreakdown: stats
    });

  } catch (error) {
    logger.error('Error fetching route statistics:', error);
    res.status(500).json({
      error: 'Failed to fetch statistics',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Helper function to calculate distance between two points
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

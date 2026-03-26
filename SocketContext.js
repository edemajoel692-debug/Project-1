import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext();

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(0);
  const { isAuthenticated, token } = useAuth();

  useEffect(() => {
    if (isAuthenticated && token) {
      // Initialize socket connection
      const newSocket = io(
        process.env.REACT_APP_SERVER_URL || 'http://localhost:3000',
        {
          auth: {
            token: token
          },
          transports: ['websocket', 'polling']
        }
      );

      // Connection events
      newSocket.on('connect', () => {
        console.log('Connected to server');
        setConnected(true);
      });

      newSocket.on('disconnect', (reason) => {
        console.log('Disconnected from server:', reason);
        setConnected(false);
      });

      newSocket.on('connect_error', (error) => {
        console.error('Connection error:', error);
        setConnected(false);
      });

      // Server events
      newSocket.on('user_count', (count) => {
        setOnlineUsers(count);
      });

      newSocket.on('bus_location_update', (data) => {
        console.log('Bus location update:', data);
        // This will be handled by components that subscribe
      });

      newSocket.on('bus_stop_arrival', (data) => {
        console.log('Bus arrival:', data);
        // Could trigger toast notifications
        showNotification(`Bus ${data.busNumber} arrived at ${data.stopName}`, 'info');
      });

      newSocket.on('emergency_alert', (alert) => {
        console.error('Emergency alert:', alert);
        showNotification(`EMERGENCY: Bus ${alert.busNumber}`, 'error');
      });

      newSocket.on('device_status_update', (data) => {
        console.log('Device status:', data);
      });

      newSocket.on('route_update', (data) => {
        console.log('Route update:', data);
      });

      newSocket.on('system_notification', (data) => {
        console.log('System notification:', data);
        showNotification(data.message, data.type || 'info');
      });

      setSocket(newSocket);

      return () => {
        newSocket.close();
      };
    } else {
      // Close socket if not authenticated
      if (socket) {
        socket.close();
        setSocket(null);
        setConnected(false);
      }
    }
  }, [isAuthenticated, token]);

  // Join bus tracking room
  const joinBusTracking = (busId) => {
    if (socket && connected) {
      socket.emit('join_bus_tracking', busId);
    }
  };

  // Leave bus tracking room
  const leaveBusTracking = (busId) => {
    if (socket && connected) {
      socket.emit('leave_bus_tracking', busId);
    }
  };

  // Join route tracking room
  const joinRouteTracking = (routeId) => {
    if (socket && connected) {
      socket.emit('join_route_tracking', routeId);
    }
  };

  // Leave route tracking room
  const leaveRouteTracking = (routeId) => {
    if (socket && connected) {
      socket.emit('leave_route_tracking', routeId);
    }
  };

  // Send emergency alert
  const sendEmergencyAlert = (data) => {
    if (socket && connected) {
      socket.emit('emergency_alert', data);
    }
  };

  // Request device status
  const requestDeviceStatus = (deviceId) => {
    if (socket && connected) {
      socket.emit('get_device_status', deviceId);
    }
  };

  // Send command to device
  const sendDeviceCommand = (deviceId, command, parameters = {}) => {
    if (socket && connected) {
      socket.emit('send_device_command', {
        deviceId,
        command,
        parameters,
        timestamp: new Date()
      });
    }
  };

  // Helper function to show notifications
  const showNotification = (message, type = 'info') => {
    // This could integrate with a toast library like react-toastify
    console.log(`[${type.toUpperCase()}] ${message}`);
    
    // For now, just use browser notifications if permitted
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(message, {
        icon: '/favicon.ico',
        body: message,
        tag: 'bus-tracking'
      });
    }
  };

  // Request notification permissions
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  const value = {
    socket,
    connected,
    onlineUsers,
    
    // Actions
    joinBusTracking,
    leaveBusTracking,
    joinRouteTracking,
    leaveRouteTracking,
    sendEmergencyAlert,
    requestDeviceStatus,
    sendDeviceCommand,
    
    // Status
    isConnected: connected,
  };

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
};

// Custom hook to use socket context
export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};

export default SocketContext;

import React from 'react';
import { useQuery } from 'react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';
import {
  TruckIcon,
  MapPinIcon,
  UserGroupIcon,
  ExclamationTriangleIcon,
  ClockIcon,
  ChartBarIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon
} from '@heroicons/react/24/outline';

const Dashboard = () => {
  const { hasPermission } = useAuth();
  const { connected, onlineUsers } = useSocket();

  // Fetch dashboard statistics
  const { data: stats, isLoading: statsLoading } = useQuery(
    'dashboard-stats',
    async () => {
      const [busStats, routeStats] = await Promise.all([
        fetch('/api/buses/stats/overview').then(res => res.json()),
        fetch('/api/routes/stats/overview').then(res => res.json())
      ]);
      return { busStats, routeStats };
    },
    {
      refetchInterval: 30000, // Refetch every 30 seconds
    }
  );

  // Fetch recent buses
  const { data: recentBuses, isLoading: busesLoading } = useQuery(
    'recent-buses',
    async () => {
      const response = await fetch('/api/buses?limit=5&status=active');
      const data = await response.json();
      return data.buses;
    },
    {
      refetchInterval: 15000, // Refetch every 15 seconds
    }
  );

  const StatCard = ({ title, value, icon: Icon, change, changeType, color = 'blue' }) => (
    <div className="bg-white overflow-hidden shadow rounded-lg">
      <div className="p-5">
        <div className="flex items-center">
          <div className="flex-shrink-0">
            <Icon className={`h-6 w-6 text-${color}-600`} />
          </div>
          <div className="ml-5 w-0 flex-1">
            <dl>
              <dt className="text-sm font-medium text-gray-500 truncate">{title}</dt>
              <dd className="flex items-baseline">
                <div className="text-2xl font-semibold text-gray-900">{value}</div>
                {change && (
                  <div className={`ml-2 flex items-baseline text-sm font-semibold ${
                    changeType === 'increase' ? 'text-green-600' : 'text-red-600'
                  }`}>
                    {changeType === 'increase' ? (
                      <ArrowTrendingUpIcon className="self-center flex-shrink-0 h-4 w-4" />
                    ) : (
                      <ArrowTrendingDownIcon className="self-center flex-shrink-0 h-4 w-4" />
                    )}
                    <span className="ml-1">{change}</span>
                  </div>
                )}
              </dd>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );

  const BusStatusCard = ({ bus }) => {
    const getStatusColor = (status) => {
      switch (status) {
        case 'active': return 'bg-green-100 text-green-800';
        case 'inactive': return 'bg-gray-100 text-gray-800';
        case 'maintenance': return 'bg-yellow-100 text-yellow-800';
        case 'emergency': return 'bg-red-100 text-red-800';
        default: return 'bg-gray-100 text-gray-800';
      }
    };

    return (
      <div className="bg-white p-4 rounded-lg shadow border border-gray-200">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="flex-shrink-0">
              <TruckIcon className="h-8 w-8 text-blue-600" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-900">{bus.busNumber}</h3>
              <p className="text-sm text-gray-500">{bus.plateNumber}</p>
            </div>
          </div>
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(bus.status)}`}>
            {bus.status}
          </span>
        </div>
        
        {bus.currentLocation && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <div className="flex items-center space-x-2 text-gray-600">
              <ClockIcon className="h-4 w-4" />
              <span>Last update: {new Date(bus.currentLocation.timestamp).toLocaleTimeString()}</span>
            </div>
            <div className="font-medium text-gray-900">
              {Math.round(bus.currentLocation.speed || 0)} km/h
            </div>
          </div>
        )}
        
        {bus.driverId && (
          <div className="mt-2 text-sm text-gray-600">
            Driver: {bus.driverId.firstName} {bus.driverId.lastName}
          </div>
        )}
      </div>
    );
  };

  if (statsLoading || busesLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="mt-1 text-sm text-gray-600">
            Welcome back! Here's what's happening with your bus fleet.
          </p>
        </div>
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <div className={`w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`}></div>
            <span className="text-sm text-gray-600">
              {connected ? `${onlineUsers} users online` : 'Offline'}
            </span>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Buses"
          value={stats?.busStats?.totalBuses || 0}
          icon={TruckIcon}
          color="blue"
        />
        <StatCard
          title="Active Buses"
          value={stats?.busStats?.activeBuses || 0}
          icon={MapPinIcon}
          color="green"
        />
        <StatCard
          title="Total Routes"
          value={stats?.routeStats?.totalRoutes || 0}
          icon={MapPinIcon}
          color="purple"
        />
        <StatCard
          title="Total Stops"
          value={stats?.routeStats?.totalStops || 0}
          icon={UserGroupIcon}
          color="yellow"
        />
      </div>

      {/* Quick Actions */}
      {hasPermission('manage_buses') && (
        <div className="bg-white shadow rounded-lg">
          <div className="px-4 py-5 sm:p-6">
            <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">Quick Actions</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                to="/tracking"
                className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                <MapIcon className="h-4 w-4 mr-2" />
                Live Tracking
              </Link>
              <Link
                to="/buses"
                className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md shadow-sm text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                <TruckIcon className="h-4 w-4 mr-2" />
                Manage Buses
              </Link>
              <Link
                to="/routes"
                className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md shadow-sm text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                <MapPinIcon className="h-4 w-4 mr-2" />
                Manage Routes
              </Link>
              <Link
                to="/reports"
                className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md shadow-sm text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                <ChartBarIcon className="h-4 w-4 mr-2" />
                View Reports
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Recent Buses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <div className="bg-white shadow rounded-lg">
            <div className="px-4 py-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg leading-6 font-medium text-gray-900">Recent Buses</h3>
                <Link
                  to="/buses"
                  className="text-sm font-medium text-blue-600 hover:text-blue-500"
                >
                  View all
                </Link>
              </div>
              <div className="space-y-3">
                {recentBuses?.map((bus) => (
                  <BusStatusCard key={bus._id} bus={bus} />
                ))}
                {(!recentBuses || recentBuses.length === 0) && (
                  <div className="text-center py-8 text-gray-500">
                    <TruckIcon className="h-12 w-12 mx-auto text-gray-400" />
                    <p className="mt-2">No active buses found</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* System Status */}
        <div>
          <div className="bg-white shadow rounded-lg">
            <div className="px-4 py-5 sm:p-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">System Status</h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className={`w-3 h-3 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`}></div>
                    <span className="text-sm font-medium text-gray-900">Connection Status</span>
                  </div>
                  <span className={`text-sm ${connected ? 'text-green-600' : 'text-red-600'}`}>
                    {connected ? 'Connected' : 'Disconnected'}
                  </span>
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                    <span className="text-sm font-medium text-gray-900">GPS Coverage</span>
                  </div>
                  <span className="text-sm text-blue-600">
                    {stats?.busStats?.locationCoverage || 0}%
                  </span>
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-3 h-3 rounded-full bg-green-500"></div>
                    <span className="text-sm font-medium text-gray-900">Active Routes</span>
                  </div>
                  <span className="text-sm text-green-600">
                    {stats?.routeStats?.activeRoutes || 0}
                  </span>
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
                    <span className="text-sm font-medium text-gray-900">Users Online</span>
                  </div>
                  <span className="text-sm text-yellow-600">
                    {onlineUsers}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Alerts Section */}
      <div className="bg-white shadow rounded-lg">
        <div className="px-4 py-5 sm:p-6">
          <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">Recent Activity</h3>
          <div className="flow-root">
            <ul className="-mb-8">
              <li>
                <div className="relative pb-8">
                  <div className="relative flex space-x-3">
                    <div>
                      <span className="h-8 w-8 rounded-full bg-blue-500 flex items-center justify-center ring-8 ring-white">
                        <TruckIcon className="h-4 w-4 text-white" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 pt-1.5 flex justify-between space-x-4">
                      <div>
                        <p className="text-sm text-gray-500">System initialized and ready for operation</p>
                      </div>
                      <div className="text-right text-sm whitespace-nowrap text-gray-500">
                        <span>Just now</span>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;

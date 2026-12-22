import { createContext, useContext, useState, useEffect } from 'react';
import { jwtDecode } from 'jwt-decode';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState(null);
  const [refreshToken, setRefreshToken] = useState(null);

  // Initialize auth state from localStorage
  useEffect(() => {
    const initializeAuth = async () => {
      const storedAccessToken = localStorage.getItem('accessToken');
      const storedRefreshToken = localStorage.getItem('refreshToken');
      const storedUser = localStorage.getItem('user');

      console.log('🔐 Initializing auth from localStorage...');
      console.log('  Access token exists:', !!storedAccessToken);
      console.log('  Refresh token exists:', !!storedRefreshToken);
      console.log('  User exists:', !!storedUser);

      if (storedAccessToken && storedUser) {
        try {
          // Check if token is expired
          const decoded = jwtDecode(storedAccessToken);
          const isExpired = decoded.exp * 1000 < Date.now();
          const expiresIn = decoded.exp * 1000 - Date.now();

          console.log('  Token expires in:', Math.floor(expiresIn / 1000), 'seconds');
          console.log('  Token expired:', isExpired);

          if (!isExpired) {
            setAccessToken(storedAccessToken);
            setRefreshToken(storedRefreshToken);
            setUser(JSON.parse(storedUser));
            console.log('✅ Auth restored from localStorage');
          } else {
            // Token expired, try to refresh
            console.log('⏰ Token expired, attempting refresh...');
            if (storedRefreshToken) {
              await refreshAccessToken(storedRefreshToken);
              console.log('✅ Token refreshed successfully');
            } else {
              console.log('❌ No refresh token, clearing auth');
              clearAuth();
            }
          }
        } catch (error) {
          console.error('❌ Error initializing auth:', error);
          clearAuth();
        }
      } else {
        console.log('ℹ️ No stored credentials found');
      }

      setLoading(false);
    };

    initializeAuth();
  }, []);

  // Login function
  const login = async (emailOrUsername, password) => {
    const response = await fetch('http://localhost:3001/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailOrUsername, password }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Login failed');
    }

    const data = await response.json();
    
    // Store tokens and user
    setAccessToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
    
    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    localStorage.setItem('user', JSON.stringify(data.user));

    return data;
  };

  // Register function
  const register = async (email, password, username, fullName) => {
    const response = await fetch('http://localhost:3001/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, username, fullName }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || error.details?.[0]?.msg || 'Registration failed');
    }

    const data = await response.json();
    
    // Store tokens and user
    setAccessToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
    
    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    localStorage.setItem('user', JSON.stringify(data.user));

    return data;
  };

  // Logout function
  const logout = async () => {
    try {
      if (refreshToken) {
        await fetch('http://localhost:3001/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
      }
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      clearAuth();
    }
  };

  // Clear auth state
  const clearAuth = () => {
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  };

  // Refresh access token
  const refreshAccessToken = async (token) => {
    try {
      const response = await fetch('http://localhost:3001/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: token }),
      });

      if (!response.ok) {
        throw new Error('Token refresh failed');
      }

      const data = await response.json();
      
      setAccessToken(data.accessToken);
      setRefreshToken(data.refreshToken);
      
      localStorage.setItem('accessToken', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);

      return data.accessToken;
    } catch (error) {
      console.error('Token refresh error:', error);
      clearAuth();
      throw error;
    }
  };

  // Get valid access token (refresh if needed)
  const getAccessToken = async () => {
    // Always read from localStorage to get the most recent token
    const currentToken = localStorage.getItem('accessToken');
    const currentRefreshToken = localStorage.getItem('refreshToken');
    
    if (!currentToken) {
      throw new Error('No access token');
    }

    // Check if token is about to expire (within 1 minute)
    try {
      const decoded = jwtDecode(currentToken);
      const expiresIn = decoded.exp * 1000 - Date.now();
      
      if (expiresIn < 60000 && currentRefreshToken) {
        // Token expires soon, refresh it
        console.log('🔄 Token expiring soon, refreshing...');
        const newToken = await refreshAccessToken(currentRefreshToken);
        return newToken;
      }
      
      return currentToken;
    } catch (error) {
      // If decoding fails, try to refresh
      if (currentRefreshToken) {
        console.log('⚠️ Token decode failed, attempting refresh...');
        return await refreshAccessToken(currentRefreshToken);
      }
      throw error;
    }
  };

  const value = {
    user,
    accessToken,
    refreshToken,
    loading,
    login,
    register,
    logout,
    getAccessToken,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

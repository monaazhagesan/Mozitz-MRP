import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

interface Role {
  id: string;
  name: string;
  is_system: boolean;
}

interface Department {
  id: string;
  name: string;
}

interface Organization {
  id: number;
  name: string;
  onboarding_completed_at: string | null;
  base_currency?: string;
}

interface User {
  id: number;
  email: string;
   currency?: string;
  organization_id?: number;
  organization?: Organization | null;
  role?: Role | null;
  permissions?: string[];
  departments?: Department[];
}

interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  signUp: (email: string, password: string, first_name?: string, last_name?: string, company?: string,   phone?: string, country?: string, currency?: string, country_code?: string) => Promise<any>;
  signIn: (email: string, password: string) => Promise<any>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<any>;
  signInWithGoogle: () => Promise<any>;
  loading: boolean;
  hasPermission: (key: string) => boolean;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

axios.defaults.baseURL = import.meta.env.VITE_API_URL;
axios.defaults.withCredentials = true;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
    const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();


  const refreshUser = async () => {
    try {
      const res = await axios.get('/api/check-session');
      if (res.data.logged_in) {
        setUser(res.data.user);
      } else {
        setUser(null);
      }
    } catch (err) {
      setUser(null);
    }
  };

  // Get logged in user on load
 useEffect(() => {
  const checkAuth = async () => {
    await refreshUser();
    setLoading(false);
  };

  checkAuth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);


const signUp = async (
  email: string,
  password: string,
  first_name?: string,
  last_name?: string,
  company?: string,
   phone?: string,
   country?: string,
  currency?: string,
  country_code?: string
) => {
  try {
    await axios.get('/sanctum/csrf-cookie');

    const res = await axios.post('/api/register', {
      email,
      password,
      first_name,
      last_name,
      company,
      phone,
      country,
      currency,
      country_code,
    });

    setUser(res.data.user);
    setSession(res.data.session ?? null);

    return { error: null };
  } catch (error: any) {
    if (error.response) {
      return {
        error: error.response.data?.message || 'Registration failed',
        errors: error.response.data?.errors || null,
        status: error.response.status,
      };
    } else if (error.request) {
      return {
        error: 'Server not responding. Please try again.',
        status: 500,
      };
    } else {
      return {
        error: error.message || 'Something went wrong',
      };
    }
  }
};

const signInWithGoogle = async () => {
  try {
    await axios.get('/sanctum/csrf-cookie');
    const res = await axios.post('/api/auth/google', {
      redirect_uri: window.location.origin,
    });

    if (res.data?.url) {
      window.location.href = res.data.url;
      return { error: null };
    }

    return { error: 'No redirect URL received' };
  } catch (error: any) {
    return { error: error.response?.data?.message || error.message || 'Google sign-in failed' };
  }
};


const signIn = async (email: string, password: string) => {
  try {
    await axios.get('/sanctum/csrf-cookie');
    const res = await axios.post('/api/login', { email, password });
    setUser(res.data.user);
    setSession(res.data.session);
    navigate('/');
    return { error: null };
  } catch (error: any) {
    // Axios error
    if (error.response) {
      const message =
        error.response.data?.message ||
        error.response.data?.error ||
        "Login failed";

      return {
        error: message,
        status: error.response.status,
        errors: error.response.data?.errors || null,
      };
    }

    // Network error
    if (error.request) {
      return { error: "Server not responding. Please try again.", status: 500 };
    }

    // Unknown error
    return { error: error.message || "Something went wrong" };
  }
};


const resetPassword = async (email: string) => {
  try {
    await axios.get('/sanctum/csrf-cookie');

    const res = await axios.post('/api/forgot-password', {
      email,
    });

    return {
      error: null,
      message: res.data.message,
    };
  } catch (error: any) {
    if (error.response) {
      return {
        error:
          error.response.data?.message ||
          'Failed to send reset email',
      };
    }

    return {
      error: 'Server not responding',
    };
  }
};

  const signOut = async () => {
    await axios.post('/logout');
    setUser(null);
    setSession(null);
    navigate('/auth');
  };

  // Super Admin (role.is_system) always passes, mirroring the backend's
  // User::hasPermission() fast-path — new permission keys added later are
  // automatically covered without the frontend needing an update.
  const hasPermission = (key: string): boolean => {
    if (!user) return false;
    if (user.role?.is_system) return true;
    return user.permissions?.includes(key) ?? false;
  };

  return (
    <AuthContext.Provider value={{ user, session, signUp, signIn, signOut, resetPassword, signInWithGoogle, loading, hasPermission, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

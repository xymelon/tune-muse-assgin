/**
 * TuneMuse application root component.
 *
 * Provides global AuthContext (authentication context), navigation bar, and page routing.
 *
 * AuthContext features:
 * - user: current logged-in user info (user_id, email, display_name)
 * - token: JWT access token
 * - isLoggedIn: whether the user is authenticated
 * - login / register / logout: authentication actions
 *
 * Navigation bar display:
 * - Not logged in: shows "Log In" button
 * - Logged in: shows username and "Log Out" button
 */

import { createContext, useState, useCallback, useEffect } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import HomePage from './pages/HomePage.tsx';
import AnalysisPage from './pages/AnalysisPage.tsx';
import HistoryPage from './pages/HistoryPage.tsx';
import ComparePage from './pages/ComparePage.tsx';
import LoginModal from './components/common/LoginModal.tsx';
import ErrorBoundary from './components/common/ErrorBoundary.tsx';
import {
  login as apiLogin,
  register as apiRegister,
  logout as apiLogout,
  isAuthenticated,
} from './services/api.ts';
import type { AuthResponse, RegisterRequest } from './types/index.ts';
import './tokens/design-tokens.css';
import './App.css';

// ---------------------------------------------------------------------------
// AuthContext type definitions
// ---------------------------------------------------------------------------

/** User information stored in the context */
interface AuthUser {
  /** Unique user ID */
  user_id: string;
  /** User email (optional) */
  email?: string;
  /** User display name (optional) */
  display_name?: string;
}

/** Complete interface provided by AuthContext */
interface AuthContextType {
  /** Current logged-in user, null when not logged in */
  user: AuthUser | null;
  /** JWT token, null when not logged in */
  token: string | null;
  /** Whether the user is logged in */
  isLoggedIn: boolean;
  /** Login action */
  login: (email: string, password: string) => Promise<AuthResponse>;
  /** Register action */
  register: (data: RegisterRequest) => Promise<AuthResponse>;
  /** Logout action */
  logout: () => void;
}

/** Key for storing user info in localStorage */
const USER_STORAGE_KEY = 'tunemuse_user';

/**
 * Authentication context.
 * Globally shares user authentication state; child components access it via useContext(AuthContext).
 */
export const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  isLoggedIn: false,
  login: () => Promise.reject(new Error('AuthContext not initialized')),
  register: () => Promise.reject(new Error('AuthContext not initialized')),
  logout: () => {},
});

// ---------------------------------------------------------------------------
// Helper function: restore user info from localStorage
// ---------------------------------------------------------------------------

/**
 * Restore logged-in user info from localStorage.
 * Also checks if the token exists; clears user info if the token is missing.
 */
function loadStoredUser(): AuthUser | null {
  if (!isAuthenticated()) {
    localStorage.removeItem(USER_STORAGE_KEY);
    return null;
  }
  try {
    const stored = localStorage.getItem(USER_STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored) as AuthUser;
    }
  } catch {
    // Ignore parse failures
  }
  return null;
}

// ---------------------------------------------------------------------------
// AuthProvider components
// ---------------------------------------------------------------------------

/** AuthProvider Props */
interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Authentication state provider component.
 * Manages login/register/logout state and persists user info to localStorage.
 */
function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(loadStoredUser);
  const [token, setToken] = useState<string | null>(
    () => localStorage.getItem('tunemuse_token'),
  );

  /** Update local state and storage from AuthResponse */
  const applyAuthResponse = useCallback((auth: AuthResponse) => {
    const authUser: AuthUser = {
      user_id: auth.user_id,
      email: auth.email,
      display_name: auth.display_name,
    };
    setUser(authUser);
    setToken(auth.token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(authUser));
  }, []);

  /** Login action: call API and update local state */
  const loginFn = useCallback(
    async (email: string, password: string): Promise<AuthResponse> => {
      const result = await apiLogin(email, password);
      applyAuthResponse(result);
      return result;
    },
    [applyAuthResponse],
  );

  /** Register action: call API and update local state */
  const registerFn = useCallback(
    async (data: RegisterRequest): Promise<AuthResponse> => {
      const result = await apiRegister(data);
      applyAuthResponse(result);
      return result;
    },
    [applyAuthResponse],
  );

  /** Logout action: clear local state and storage */
  const logoutFn = useCallback(() => {
    apiLogout();
    setUser(null);
    setToken(null);
    localStorage.removeItem(USER_STORAGE_KEY);
  }, []);

  /** Listen for logout events in other tabs (cross-tab sync) */
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'tunemuse_token' && !e.newValue) {
        setUser(null);
        setToken(null);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const contextValue: AuthContextType = {
    user,
    token,
    isLoggedIn: !!token,
    login: loginFn,
    register: registerFn,
    logout: logoutFn,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// NavBar components
// ---------------------------------------------------------------------------

/**
 * Top navigation bar component.
 * Shows Log In button when not logged in; shows username, History link, and Log Out button when logged in.
 */
function NavBar() {
  const [showLoginModal, setShowLoginModal] = useState(false);

  return (
    <AuthContext.Consumer>
      {({ user, isLoggedIn, logout: doLogout }) => (
        <nav className="app-nav" role="navigation" aria-label="Main navigation">
          <Link to="/" className="app-nav__brand">
            TuneMuse
          </Link>

          <div className="app-nav__actions">
            {isLoggedIn ? (
              <>
                <Link to="/history" className="app-nav__link">
                  History
                </Link>
                <span className="app-nav__user">
                  {user?.display_name || user?.email || 'User'}
                </span>
                <button
                  className="app-nav__button app-nav__button--secondary"
                  onClick={doLogout}
                  type="button"
                >
                  Log Out
                </button>
              </>
            ) : (
              <button
                className="app-nav__button app-nav__button--primary"
                onClick={() => setShowLoginModal(true)}
                type="button"
              >
                Log In
              </button>
            )}
          </div>

          {showLoginModal && (
            <LoginModal
              onClose={() => setShowLoginModal(false)}
              onSuccess={() => setShowLoginModal(false)}
            />
          )}
        </nav>
      )}
    </AuthContext.Consumer>
  );
}

// ---------------------------------------------------------------------------
// App root component
// ---------------------------------------------------------------------------

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <NavBar />
        <div className="app-container" id="main-content" role="main">
          <ErrorBoundary>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/analysis/:sessionId" element={<AnalysisPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/compare" element={<ComparePage />} />
            </Routes>
          </ErrorBoundary>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;

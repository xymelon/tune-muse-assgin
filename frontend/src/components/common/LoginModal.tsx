/**
 * LoginModal Log in/Register popup component.
 *
 * Supports switching between two modes:
 * - Login(Login): Email + password
 * - Register(Registration): Email + password + Optional display name
 *
 * Called after success onSuccess Call back and close the popup window.
 * Displays an error message within the form in case of failure.
 *
 * @example
 * ```tsx
 * <LoginModal
 *   onClose={() => setShowModal(false)}
 *   onSuccess={(authResponse) => updateUser(authResponse)}
 * />
 * ```
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { FormEvent } from 'react';
import { login, register } from '../../services/api.ts';
import { ApiError } from '../../services/api.ts';
import type { AuthResponse } from '../../types/index.ts';
import './LoginModal.css';

/** Pop-up mode: login or register */
type ModalMode = 'login' | 'register';

/** LoginModal component Props */
interface LoginModalProps {
  /** Close pop-up window callback */
  onClose: () => void;
  /** Authentication success callback, passed in the response returned by the backend AuthResponse */
  onSuccess: (auth: AuthResponse) => void;
}

function LoginModal({ onClose, onSuccess }: LoginModalProps) {
  const [mode, setMode] = useState<ModalMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  /** Reference to the first input box in the pop-up window, used for automatic focus */
  const emailInputRef = useRef<HTMLInputElement>(null);

  // Automatically focus on the email input box when the pop-up window opens
  useEffect(() => {
    emailInputRef.current?.focus();
  }, []);

  // Clear error message when switching modes
  useEffect(() => {
    setError('');
  }, [mode]);

  /**
   * Handle form submission.
   * Call login or register based on current mode API.
   */
  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setError('');
      setLoading(true);

      try {
        let result: AuthResponse;

        if (mode === 'login') {
          result = await login(email, password);
        } else {
          result = await register({
            email,
            password,
            display_name: displayName || undefined,
          });
        }

        onSuccess(result);
      } catch (err) {
        if (err instanceof ApiError) {
          setError(err.message);
        } else if (err instanceof Error) {
          setError(err.message);
        } else {
          setError('An unexpected error occurred. Please try again.');
        }
      } finally {
        setLoading(false);
      }
    },
    [mode, email, password, displayName, onSuccess],
  );

  /**
   * Click to process the mask layer to close the pop-up window.
   * Close is only triggered when the mask layer itself (not inside the popup card) is clicked.
   */
  const handleOverlayClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget) {
        onClose();
      }
    },
    [onClose],
  );

  /**
   * Handling the keyboard Escape Close the pop-up window.
   */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  /** Current mode title */
  const title = mode === 'login' ? 'Log In' : 'Create Account';
  /** Submit button text */
  const submitText = loading
    ? 'Please wait...'
    : mode === 'login'
      ? 'Log In'
      : 'Register';

  return (
    <div
      className="login-modal__overlay"
      onClick={handleOverlayClick}
      role="presentation"
    >
      <div
        className="login-modal__dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        {/* close button */}
        <button
          className="login-modal__close"
          onClick={onClose}
          type="button"
          aria-label="Close"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        <h2 className="login-modal__title">{title}</h2>

        <form className="login-modal__form" onSubmit={handleSubmit}>
          {/* error message */}
          {error && (
            <div className="login-modal__error" role="alert">
              {error}
            </div>
          )}

          {/* Email field */}
          <div className="login-modal__field">
            <label className="login-modal__label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              ref={emailInputRef}
              className="login-modal__input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@email.com"
              required
              autoComplete="email"
            />
          </div>

          {/* password field */}
          <div className="login-modal__field">
            <label className="login-modal__label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              className="login-modal__input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </div>

          {/* Registration mode extra field: display name */}
          {mode === 'register' && (
            <div className="login-modal__field">
              <label className="login-modal__label" htmlFor="login-display-name">
                Display Name (optional)
              </label>
              <input
                id="login-display-name"
                className="login-modal__input"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="How should we call you?"
                autoComplete="name"
              />
            </div>
          )}

          {/* submit button */}
          <button
            className="login-modal__submit"
            type="submit"
            disabled={loading}
          >
            {submitText}
          </button>

          {/* Mode switch link */}
          <p className="login-modal__toggle">
            {mode === 'login' ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  className="login-modal__toggle-link"
                  type="button"
                  onClick={() => setMode('register')}
                >
                  Register
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  className="login-modal__toggle-link"
                  type="button"
                  onClick={() => setMode('login')}
                >
                  Log In
                </button>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}

export default LoginModal;

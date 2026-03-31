/**
 * ErrorBoundary Global error boundary component.
 *
 * Capture the subcomponent tree React rendering error,
 * Prevent the entire app from crashing with a white screen and display user-friendly error prompts and retry buttons.
 *
 * use React class component implementation (React 18 middle Error Boundary Class components are still required).
 *
 * @example
 * ```tsx
 * <ErrorBoundary>
 *   <App />
 * </ErrorBoundary>
 * ```
 */

import { Component } from 'react';
import type { ReactNode, ErrorInfo } from 'react';

/** ErrorBoundary Component property interface */
interface ErrorBoundaryProps {
  /** subcomponent tree */
  children: ReactNode;
}

/** ErrorBoundary The internal state of the component */
interface ErrorBoundaryState {
  /** Whether the error has been caught */
  hasError: boolean;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  /**
   * Static lifecycle methods: Update state when a child component throws an error.
   * React will be used in the next render state.
   */
  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  /**
   * Error logging (only development phase prints to console).
   * The production environment can be replaced by remote log reporting.
   */
  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Only log error information to the console and do not expose technical details to users
    console.error('[ErrorBoundary] Caught an error:', error, errorInfo);
  }

  /**
   * Resets the error status, allowing the user to try again.
   * Click"Try Again"Triggered when button is pressed.
   */
  handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary" role="alert">
          <div className="error-boundary__content">
            {/* Error icon: shield with exclamation mark */}
            <svg
              className="error-boundary__icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>

            <h1 className="error-boundary__title">
              Something went wrong
            </h1>
            <p className="error-boundary__message">
              An unexpected error occurred. Please try again or refresh the page.
            </p>

            <button
              className="error-boundary__retry-button"
              onClick={this.handleRetry}
              type="button"
            >
              Try Again
            </button>
          </div>

          <style>{errorBoundaryStyles}</style>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * ErrorBoundary Error fallback page inline style.
 * use design tokens Keep it consistent with the overall look of the app.
 */
const errorBoundaryStyles = `
  .error-boundary {
    min-height: 60vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-8);
    font-family: var(--font-family);
  }

  .error-boundary__content {
    text-align: center;
    max-width: 420px;
  }

  .error-boundary__icon {
    width: 64px;
    height: 64px;
    color: var(--color-warning);
    margin-bottom: var(--space-6);
  }

  .error-boundary__title {
    font-size: var(--font-size-2xl);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-primary);
    margin: 0 0 var(--space-3) 0;
  }

  .error-boundary__message {
    font-size: var(--font-size-md);
    color: var(--color-text-secondary);
    line-height: var(--line-height-relaxed);
    margin: 0 0 var(--space-8) 0;
  }

  .error-boundary__retry-button {
    padding: var(--space-3) var(--space-8);
    background-color: var(--color-primary);
    color: var(--color-text-on-primary);
    border: none;
    border-radius: var(--radius-md);
    font-family: var(--font-family);
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    transition: background-color var(--transition-fast);
    box-shadow: var(--shadow-sm);
  }

  .error-boundary__retry-button:hover {
    background-color: var(--color-primary-dark);
    box-shadow: var(--shadow-md);
  }

  .error-boundary__retry-button:focus-visible {
    outline: 3px solid var(--color-primary-light);
    outline-offset: 2px;
  }
`;

export default ErrorBoundary;

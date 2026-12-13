import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportRenderError } from './errorMonitoring';

interface RouteErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
}

interface RouteErrorBoundaryState {
  failed: boolean;
}

/** Keeps a render failure recoverable without exposing profile data or stacks. */
export class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { failed: true };
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    reportRenderError(error);
    if (import.meta.env.DEV) console.error('NestMate could not render this page:', error);
  }

  render() {
    if (this.state.failed) {
      return (
        <main id="main-content" tabIndex={-1} role="alert" style={{ padding: '2rem', maxWidth: '36rem', margin: 'auto' }}>
          <h1>This page couldn’t load</h1>
          <p>Try reloading the page or returning to the home page.</p>
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => this.setState({ failed: false })}
              style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', cursor: 'pointer' }}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', background: '#c94318', color: '#fff', border: 'none', cursor: 'pointer' }}
            >
              Reload page
            </button>
            <a href="/" style={{ padding: '0.5rem 1rem', textDecoration: 'underline' }}>Return home</a>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

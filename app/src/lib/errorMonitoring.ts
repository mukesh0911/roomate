const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
let monitoringSdk: typeof import('@sentry/browser') | undefined;

export async function initializeErrorMonitoring() {
  if (!dsn || !import.meta.env.PROD) return;
  const sdk = await import('@sentry/browser');
  sdk.init({
    dsn,
    release: import.meta.env.VITE_RELEASE_SHA,
    environment: import.meta.env.VITE_RELEASE_ENVIRONMENT || 'production',
    defaultIntegrations: false,
    integrations: [sdk.globalHandlersIntegration()],
    beforeSend(event) {
      const values = event.exception?.values?.map(exception => ({
        type: 'BrowserError',
        value: 'Unhandled application error',
        stacktrace: {
          frames: exception.stacktrace?.frames?.flatMap(frame => {
            if (!frame.filename) return [];
            try {
              const source = new URL(frame.filename, window.location.origin);
              const asset = source.pathname.match(/^\/assets\/[\w.-]+\.js$/);
              return asset && source.origin === window.location.origin
                ? [{ filename: asset[0], lineno: frame.lineno, colno: frame.colno, in_app: true }]
                : [];
            } catch {
              return [];
            }
          }),
        },
      }));
      return {
        type: event.type,
        event_id: event.event_id,
        timestamp: event.timestamp,
        release: event.release,
        environment: event.environment,
        platform: 'javascript',
        level: 'error',
        exception: { values },
      };
    },
  });
  monitoringSdk = sdk;
}

export function reportRenderError(error: Error) {
  monitoringSdk?.captureException(error);
}

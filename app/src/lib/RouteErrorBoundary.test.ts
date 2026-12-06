import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { RouteErrorBoundary } from './RouteErrorBoundary';

describe('RouteErrorBoundary', () => {
  it('captures render errors via static lifecycle and clears failure when resetKey changes', () => {
    expect(RouteErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });

    const boundary = new RouteErrorBoundary({
      resetKey: '/explore',
      children: React.createElement('div', null, 'Recovered content'),
    });
    const setStateSpy = vi.spyOn(boundary, 'setState').mockImplementation(() => {});

    boundary.state = { failed: true };
    boundary.componentDidUpdate({ resetKey: '/explore', children: null });
    expect(setStateSpy).not.toHaveBeenCalled();

    boundary.componentDidUpdate({ resetKey: '/profile', children: null });
    expect(setStateSpy).toHaveBeenCalledWith({ failed: false });
  });

  it('renders an accessible #main-content fallback view when failed is true', () => {
    const boundary = new RouteErrorBoundary({
      resetKey: '/explore',
      children: React.createElement('div', null, 'OK'),
    });
    boundary.state = { failed: true };
    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(html).toContain('id="main-content"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Try again');
    expect(html).toContain('Return home');
  });
});

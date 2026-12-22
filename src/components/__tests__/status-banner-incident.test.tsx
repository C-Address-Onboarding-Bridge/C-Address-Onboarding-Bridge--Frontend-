import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusBanner } from '../status-banner';
import { useHealthStatus } from '@/hooks/useHealthStatus';
import type { HealthStatus } from '@/lib/api';

/**
 * Incident link / status page link on the degraded banner (#1191).
 */

vi.mock('@/hooks/useHealthStatus', () => ({
  useHealthStatus: vi.fn(),
}));

function setHealth(health: HealthStatus | null, isDegraded: boolean) {
  vi.mocked(useHealthStatus).mockReturnValue({
    health,
    isDegraded,
    isLoading: false,
    error: null,
    refresh: vi.fn(),
  });
}

describe('StatusBanner incident link (#1191)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the incident title and a status page link when the backend reports one', () => {
    setHealth(
      {
        status: 'degraded',
        timestamp: '2026-01-01T00:00:00Z',
        services: { horizon: 'up', soroban_rpc: 'down', api: 'up' },
        circuitBreakers: {},
        incidentTitle: 'Soroban RPC elevated latency',
        incidentUrl: 'https://status.example.com/incidents/42',
      },
      true,
    );

    render(<StatusBanner />);

    expect(screen.getByText('Soroban RPC elevated latency')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'View status page' });
    expect(link).toHaveAttribute('href', 'https://status.example.com/incidents/42');
  });

  it('shows no incident title or link when the backend does not report one', () => {
    setHealth(
      {
        status: 'degraded',
        timestamp: '2026-01-01T00:00:00Z',
        services: { horizon: 'up', soroban_rpc: 'down', api: 'up' },
        circuitBreakers: {},
      },
      true,
    );

    render(<StatusBanner />);

    expect(screen.queryByRole('link', { name: 'View status page' })).not.toBeInTheDocument();
  });

  it('hides the incident link entirely while healthy', () => {
    setHealth(
      {
        status: 'healthy',
        timestamp: '2026-01-01T00:00:00Z',
        services: {},
        circuitBreakers: {},
        incidentTitle: 'Stale incident',
        incidentUrl: 'https://status.example.com/incidents/1',
      },
      false,
    );

    render(<StatusBanner />);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Stale incident')).not.toBeInTheDocument();
  });
});

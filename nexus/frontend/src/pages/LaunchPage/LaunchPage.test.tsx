import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { LaunchPage } from './LaunchPage';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('uses agent actions, confirms stop and disables control when status is unavailable', async () => {
  const core = {
    id: 'core_sim', label: 'Core Simulation', state: 'RUNNING', health: 'NOT_CHECKED',
    available: true, owned: true, allowed_actions: ['stop', 'restart'], started_at: null,
    transitioned_at: '', exit_code: null, last_error: null,
  };
  const external = { ...core, id: 'core', label: 'Core', state: 'UNMANAGED', owned: false };
  const response = (body: unknown, ok = true) => ({ ok, json: async () => body });
  const fetch = vi.fn()
    .mockResolvedValueOnce(response({ systems: [core, external] }))
    .mockResolvedValueOnce(response({ ...core, state: 'STOPPING', allowed_actions: [] }))
    .mockResolvedValue(response({ detail: 'Onboard launch agent is unavailable' }, false));
  vi.stubGlobal('fetch', fetch);
  render(<LaunchPage live />);

  const simulation = within(await screen.findByRole('region', { name: 'Core Simulation' }));
  expect(simulation.getByText('Health')).toBeVisible();
  expect(simulation.getByText('NOT CHECKED')).toBeVisible();
  expect(simulation.getByText('Runtime').nextElementSibling).toHaveTextContent('—');
  expect(simulation.getByText('Owned by agent')).not.toBeVisible();
  fireEvent.click(simulation.getByText('Details'));
  expect(simulation.getByText('Owned by agent')).toBeVisible();
  expect(within(screen.getByRole('region', { name: 'Core' })).queryByRole('button')).toBeNull();
  const stop = simulation.getByRole('button', { name: 'Stop' });
  fireEvent.click(stop);
  const dialog = within(screen.getByRole('group', { name: 'Stop Core Simulation?' }));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(stop, { detail: 1 });
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(within(screen.getByRole('group', { name: 'Stop Core Simulation?' })).getByRole('button', { name: 'Stop' }), { detail: 2 });
  expect(fetch).toHaveBeenNthCalledWith(2, '/api/systems/core_sim/stop', { method: 'POST' });
  expect(stop).toBeDisabled();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Onboard launch agent is unavailable'));
  expect(screen.queryByRole('region', { name: 'Core Simulation' })).not.toBeInTheDocument();
});

test('requires confirmation before starting a stopped profile', async () => {
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ systems: [{
      id: 'core_sim', label: 'Core Simulation', state: 'STOPPED', health: 'NOT_CHECKED',
      available: true, owned: false, allowed_actions: ['start'], started_at: null,
      transitioned_at: '', exit_code: null, last_error: null,
    }] }),
  });
  vi.stubGlobal('fetch', fetch);
  render(<LaunchPage live />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
  expect(screen.getByRole('group', { name: 'Start Core Simulation?' })).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('shows the completed runtime for a stopped launch', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ systems: [{
      id: 'core_sim', label: 'Core Simulation', state: 'STOPPED', health: 'NOT_CHECKED',
      available: true, owned: false, allowed_actions: ['start'], exit_code: null, last_error: null,
      started_at: '2026-01-01T00:00:00Z', transitioned_at: '2026-01-01T00:01:12Z',
    }] }),
  }));
  render(<LaunchPage live />);
  expect(await screen.findByText('1m 12s')).toBeVisible();
});

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LogsPage } from './LogsPage';

it('selects a namespace by its name and expands it independently', async () => {
  const user = userEvent.setup();
  render(<LogsPage />);
  const sources = within(screen.getByRole('region', { name: 'Log sources' }));
  const logStream = within(screen.getByRole('region', { name: 'Log stream' }));

  expect(logStream.getByRole('combobox', { name: 'Minimum level' })).toHaveValue('20');
  expect(logStream.getByText('Starting Core Simulation')).toBeVisible();
  await user.click(sources.getByRole('button', { name: 'core' }));
  expect(logStream.queryByText('Starting Core Simulation')).not.toBeInTheDocument();
  expect(logStream.getByText('Simulation clock available')).toBeVisible();
  expect(sources.getByRole('button', { name: 'Expand core' })).toHaveAttribute('aria-expanded', 'false');

  await user.click(sources.getByRole('button', { name: 'Expand core' }));
  await user.click(sources.getByRole('button', { name: 'Expand core.sim' }));
  await user.click(sources.getByRole('button', { name: 'sim only' }));
  expect(logStream.getByText('Waiting for the simulation clock')).toBeVisible();
  expect(logStream.queryByText('Simulation clock available')).not.toBeInTheDocument();

  await user.click(sources.getByRole('button', { name: 'Collapse ROS' }));
  await user.click(sources.getByRole('button', { name: 'ROS /rosout' }));
  expect(logStream.getByText('Starting Core Simulation')).toBeVisible();
  expect(sources.getByRole('button', { name: 'Expand ROS' })).toHaveAttribute('aria-expanded', 'false');
  expect(sources.queryByRole('button', { name: 'core' })).not.toBeInTheDocument();

  await user.click(sources.getByRole('button', { name: 'HTTP / Uvicorn' }));
  const httpStream = within(screen.getByRole('region', { name: 'Log stream' }));
  expect(httpStream.getByRole('combobox', { name: 'Minimum level' })).toHaveValue('20');
  expect(httpStream.getByText('Application startup complete.')).toBeVisible();
});

it('keeps filters and expanded ROS folders across source and sidebar changes', async () => {
  const user = userEvent.setup();
  render(<LogsPage />);
  await user.click(screen.getByRole('button', { name: 'Expand core' }));
  await user.click(screen.getByRole('button', { name: 'Expand core.sim' }));
  await user.selectOptions(screen.getByRole('combobox'), '30');
  await user.type(screen.getByRole('searchbox'), 'waiting');
  await user.click(screen.getByRole('button', { name: 'HTTP / Uvicorn' }));
  expect(screen.getByRole('combobox')).toHaveValue('30');
  expect(screen.getByRole('searchbox')).toHaveValue('waiting');
  await user.click(screen.getByRole('button', { name: 'Hide sources' }));
  expect(screen.queryByRole('region', { name: 'Log sources' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Show sources' }));
  await user.click(screen.getByRole('button', { name: 'sim only' }));
  expect(screen.getByText('Waiting for the simulation clock')).toBeVisible();
});

it('copies a log entry and resumes from a paused view', async () => {
  const user = userEvent.setup();
  render(<LogsPage />);
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  expect(screen.getByText('Paused · Sample data')).toBeVisible();
  const entry = screen.getByText('Starting Core Simulation').closest('li')!;
  await user.click(within(entry).getByRole('button', { name: 'Copy log entry' }));
  expect(await navigator.clipboard.readText()).toContain('Starting Core Simulation');
  await user.click(screen.getByRole('button', { name: 'Resume' }));
  expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
});

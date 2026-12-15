import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PlaceholderPage } from '../PlaceholderPage/PlaceholderPage';
import { CameraStationPage } from './CameraStationPage';

const startWhep = vi.hoisted(() => vi.fn((_url: unknown, _video: unknown, _signal: unknown, _onLive: () => void) => new Promise<void>(() => undefined)));

vi.mock('../../features/cameras/whepSession', () => ({
  whepUrl: (path: string) => `http://127.0.0.1:8889/${path}/whep`,
  startWhep: (url: unknown, video: unknown, signal: unknown, onLive: () => void) => startWhep(url, video, signal, onLive),
}));

describe('Camera station', () => {
  afterEach(() => {
    window.localStorage.clear();
    startWhep.mockReset();
    startWhep.mockImplementation(() => new Promise(() => undefined));
    vi.unstubAllGlobals();
  });

  it('opens from the camera workspace', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/cameras']}>
        <Routes>
          <Route path="/cameras" element={<PlaceholderPage />} />
          <Route path="/cameras/station" element={<CameraStationPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('link', { name: 'Camera station' }));
    expect(screen.getByRole('heading', { name: 'Camera station' })).toBeVisible();
  });

  it('changes the grid from 1 to 16 cameras and expands a feed', async () => {
    const user = userEvent.setup();
    render(<CameraStationPage />);

    expect(screen.getByRole('heading', { name: 'Camera station' })).toBeVisible();
    expect(screen.getAllByRole('button', { name: /Camera / })).toHaveLength(6);
    const tile = (name: string) => screen.getByRole('button', { name }).parentElement as HTMLElement;
    expect(within(tile('Camera 1, Front navigation')).getByText('10.0.0.28')).toBeVisible();
    expect(within(tile('Camera 2, Rear navigation')).getByText('10.0.0.29')).toBeVisible();
    expect(within(tile('Camera 4, Camera 4')).getByText('OFFLINE')).toBeVisible();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Camera grid' }), '1');
    expect(screen.getAllByRole('button', { name: /Camera / })).toHaveLength(1);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Camera grid' }), '16');
    expect(screen.getAllByRole('button', { name: /Camera / })).toHaveLength(16);

    await user.click(screen.getByRole('button', { name: 'Camera 2, Rear navigation' }));
    const dialog = screen.getByRole('dialog', { name: 'Camera 2, Rear navigation' });
    expect(dialog).toBeVisible();
    expect(within(dialog).getByText('10.0.0.29')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Close camera' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Camera 5, Camera 5' }));
    expect(screen.getByRole('dialog', { name: 'Camera 5, Camera 5' })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the rover rotation on a camera that is not live yet', () => {
    window.localStorage.setItem('nexus.camera-rotation', JSON.stringify({ 'front-nav': 180 }));
    render(<CameraStationPage />);

    const frontTile = screen.getByRole('button', { name: 'Camera 1, Front navigation' }).parentElement;
    expect(frontTile?.querySelector('[class*="offline"]')).toHaveStyle({ transform: 'rotate(180deg)' });

    const cell = screen.getByRole('button', { name: 'Camera 4, Camera 4' }).parentElement?.parentElement as HTMLElement;
    fireEvent.pointerEnter(cell);
    expect(within(cell).queryByRole('button', { name: 'Rotate camera 4' })).not.toBeInTheDocument();
  });

  it('shows Rotate camera only while a live feed is hovered', async () => {
    startWhep.mockImplementation((_url, _video, _signal, onLive) => {
      onLive();
      return new Promise(() => undefined);
    });
    vi.stubGlobal('RTCPeerConnection', class RTCPeerConnection {});
    const user = userEvent.setup();
    render(<CameraStationPage />);

    const cell = screen.getByRole('button', { name: 'Camera 1, Front navigation' }).parentElement?.parentElement as HTMLElement;
    const rotate = within(cell).getByRole('button', { name: 'Rotate camera 1' });
    expect(rotate).toHaveAttribute('data-visible', 'false');
    fireEvent.pointerEnter(cell);
    expect(rotate).toHaveAttribute('data-visible', 'true');
    expect(rotate).toHaveTextContent('Rotate camera');

    await user.click(rotate);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('nexus.camera-rotation') ?? '{}')['front-nav']).toBe(90);

    const offline = screen.getByRole('button', { name: 'Camera 4, Camera 4' }).parentElement?.parentElement as HTMLElement;
    fireEvent.pointerEnter(offline);
    expect(within(offline).queryByRole('button', { name: 'Rotate camera 4' })).not.toBeInTheDocument();
  });
});

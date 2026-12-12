import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof window !== 'undefined' && !window.URL.createObjectURL) {
    window.URL.createObjectURL = () => '';
  }
});
import { MatchListSchema } from './api/schemas.js';
import BrandLogo from './components/BrandLogo.jsx';
import ConnectedRouteMap from './components/ConnectedRouteMap.jsx';
import MatchCard from './components/MatchCard.jsx';
import PlacePicker from './components/PlacePicker.jsx';
import { ConfirmDialog, RouteCategorySelector } from './components/UiPrimitives.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { LoginPage } from './pages/AuthPages.jsx';
import { MatchDetailPage } from './pages/MatchesFlowPages.jsx';
import { strings } from './strings/en.js';
import { formatPaiseINR } from './utils/format.js';

describe('CommutePool UI & Schemas', () => {
  it('formats INR paise cleanly', () => {
    expect(formatPaiseINR(6000)).toBe('₹60');
    expect(formatPaiseINR(0)).toBe('₹0');
  });

  it('renders S1 LoginPage with accessible labels', () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false });
    render(
      <AuthProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(screen.getByText(strings.auth.loginTitle)).toBeInTheDocument();
    expect(screen.getByLabelText(strings.auth.email)).toBeInTheDocument();
    expect(screen.getByLabelText(strings.auth.password)).toBeInTheDocument();
  });

  it('renders C7 MatchCard and validates MatchListSchema', () => {
    const payload = {
      request_id: 1,
      matches: [
        {
          commute_id: 10,
          driver: {
            id: 2,
            display_name: 'Karan V.',
            community_id: 1,
            vehicle_make: 'Swift',
            vehicle_colour: 'White',
            smoking_ok: false,
          },
          depart_local_time: '08:30:00',
          days_mask: 31,
          seats_left_min: 2,
          meeting_mode: 'route',
          detour_min: 1,
          walk_m: 320,
          time_diff_min: 4,
          score: 75,
          reason: 'Meet on route, you walk 320 m',
          estimated_cost_share_paise: 6000,
          driver_origin_approx: { lat: 21.25, lng: 81.63 },
          driver_dest_approx: { lat: 21.19, lng: 81.35 },
          meeting_pickup_approx: { lat: 21.24, lng: 81.57 },
          meeting_dropoff_approx: { lat: 21.2, lng: 81.4 },
          trimmed_route: [],
          available_dates: [{ ride_id: 5, ride_date: '2026-12-15', seats_left: 2 }],
          options: [{ mode: 'route', detour_min: 1, walk_m: 320, time_diff_min: 4, score: 75 }],
        },
      ],
    };

    const parsed = MatchListSchema.parse(payload);
    render(
      <MatchCard match={parsed.matches[0]} onDetails={() => {}} onRequest={() => {}} />
    );
    expect(screen.getByText('Karan V.')).toBeInTheDocument();
    expect(screen.getByText('Score 75')).toBeInTheDocument();
    expect(screen.getByText('Meet on route, you walk 320 m')).toBeInTheDocument();
  });

  it('renders ConfirmDialog with dialog role and MatchDetailPage on direct URL', async () => {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Confirm?"
        message="Proceed"
        onCancel={onCancel}
        onConfirm={() => {}}
      />
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          request_id: 1,
          matches: [
            {
              commute_id: 10,
              driver: {
                id: 2,
                display_name: 'Karan V.',
                community_id: 1,
                vehicle_make: 'Swift',
                vehicle_colour: 'White',
                smoking_ok: false,
              },
              depart_local_time: '08:30:00',
              days_mask: 31,
              seats_left_min: 2,
              meeting_mode: 'route',
              detour_min: 1,
              walk_m: 320,
              time_diff_min: 4,
              score: 75,
              reason: 'Meet on route, you walk 320 m',
              estimated_cost_share_paise: 6000,
              driver_origin_approx: { lat: 21.25, lng: 81.63 },
              driver_dest_approx: { lat: 21.19, lng: 81.35 },
              meeting_pickup_approx: { lat: 21.24, lng: 81.57 },
              meeting_dropoff_approx: { lat: 21.2, lng: 81.4 },
              trimmed_route: [],
              available_dates: [{ ride_id: 5, ride_date: '2026-12-15', seats_left: 2 }],
              options: [{ mode: 'route', detour_min: 1, walk_m: 320, time_diff_min: 4, score: 75 }],
            },
          ],
        }),
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/requests/1/matches/10']}>
          <Routes>
            <Route path="/requests/:requestId/matches/:commuteId" element={<MatchDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Karan V.')).toBeInTheDocument();
    expect(await screen.findByText(/2026-12-15/)).toBeInTheDocument();
  });

  it('renders BrandLogo, RouteCategorySelector, and custom PlacePicker', () => {
    render(
      <div>
        <BrandLogo />
        <RouteCategorySelector value="college" onChange={() => {}} />
        <PlacePicker
          label="Pickup"
          value={{ label: 'Custom Spot', lat: 21.25, lng: 81.63 }}
          onChange={() => {}}
        />
      </div>
    );
    expect(screen.getByText('College')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Office')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByPlaceholderText('Search any college, office, or address…')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Custom Spot')).toBeInTheDocument();
  });

  it('renders ConnectedRouteMap with Start/End pin toggles', () => {
    render(
      <ConnectedRouteMap
        start={{ label: 'A', lat: 21.25, lng: 81.6 }}
        end={{ label: 'B', lat: 21.19, lng: 81.35 }}
        onStartChange={() => {}}
        onEndChange={() => {}}
      />
    );
    expect(screen.getByText('Set Start (A)')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Set End (B)')).toHaveAttribute('aria-pressed', 'false');
  });
});

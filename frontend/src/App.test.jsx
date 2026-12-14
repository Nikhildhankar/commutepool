import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
import {
  ConfirmDialog,
  DayChips,
  RouteCategorySelector,
  SchedulePicker,
  TimeWindowInput,
  weekdayBitForISO,
} from './components/UiPrimitives.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { LoginPage } from './pages/AuthPages.jsx';
import HomePage from './pages/HomePage.jsx';
import { MatchDetailPage } from './pages/MatchesFlowPages.jsx';
import { strings } from './strings/en.js';
import { formatPaiseINR, formatShortDate, istDatePlusDays, titleCaseFirstName } from './utils/format.js';
import { formatVehicleBadge, getSuggestedAndMaxRatePaise } from './utils/vehiclePricing.js';
import { fitBoundsToCoords, makeApproxCirclePolygon } from './utils/mapStyle.js';

describe('CommutePool UI & Schemas', () => {
  it('formats INR paise cleanly', () => {
    expect(formatPaiseINR(6000)).toBe('₹60');
    expect(formatPaiseINR(0)).toBe('₹0');
  });

  it('renders S1 LoginPage with mobile or email + password fields', () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false });
    render(
      <AuthProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(screen.getByText(strings.auth.loginTitle)).toBeInTheDocument();
    expect(screen.getByLabelText(strings.auth.identifier)).toBeInTheDocument();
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

  it('renders ConnectedRouteMap with Start/End pin toggles and Swap button', () => {
    const onStartChange = vi.fn();
    const onEndChange = vi.fn();
    const a = { label: 'A', lat: 21.25, lng: 81.6 };
    const b = { label: 'B', lat: 21.19, lng: 81.35 };
    render(
      <ConnectedRouteMap
        start={a}
        end={b}
        onStartChange={onStartChange}
        onEndChange={onEndChange}
      />
    );
    expect(screen.getByText('Set Start (A)')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Set End (B)')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByLabelText('Swap start and end'));
    expect(onStartChange).toHaveBeenCalledWith(b);
    expect(onEndChange).toHaveBeenCalledWith(a);
  });

  it('computes map bounds and privacy circle polygons cleanly', () => {
    const mockMap = { fitBounds: vi.fn(), flyTo: vi.fn() };
    fitBoundsToCoords(mockMap, [{ lat: 18.52, lng: 73.85 }]);
    expect(mockMap.flyTo).toHaveBeenCalledTimes(1);

    fitBoundsToCoords(mockMap, [
      { lat: 18.52, lng: 73.85 },
      { lat: 18.59, lng: 73.74 },
    ]);
    expect(mockMap.fitBounds).toHaveBeenCalledTimes(1);

    const poly = makeApproxCirclePolygon(18.52, 73.85, 300);
    expect(poly.geometry.type).toBe('Polygon');
    expect(poly.geometry.coordinates[0].length).toBeGreaterThan(10);
  });

  it('formats short dates and renders DayChips with quick presets', () => {
    expect(formatShortDate('2026-12-25')).toMatch(/25 Dec/);
    const onChange = vi.fn();
    render(<DayChips mask={31} onChange={onChange} />);
    expect(screen.getByText('Mon')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Sun')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByText('Every day'));
    expect(onChange).toHaveBeenCalledWith(127);
  });

  it('syncs weekday bit in SchedulePicker and supports Time period mode in TimeWindowInput', () => {
    expect(weekdayBitForISO('2026-12-14')).toBe(1); // Monday
    const onDaysMaskChange = vi.fn();
    render(
      <SchedulePicker
        startDate="2026-12-13"
        endDate="2026-12-13"
        daysMask={64}
        onStartChange={() => {}}
        onEndChange={() => {}}
        onDaysMaskChange={onDaysMaskChange}
      />
    );
    fireEvent.click(screen.getByText('Specific day'));
    fireEvent.change(screen.getByLabelText('Pick date'), { target: { value: '2026-12-14' } });
    expect(onDaysMaskChange).toHaveBeenCalledWith(1);

    const onTimeChange = vi.fn();
    const onWindowChange = vi.fn();
    render(
      <TimeWindowInput
        label="Pickup time"
        time="08:30"
        windowMin={15}
        onTimeChange={onTimeChange}
        onWindowChange={onWindowChange}
      />
    );
    fireEvent.click(screen.getByText('Time period'));
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '09:15' } });
    expect(onTimeChange).toHaveBeenCalled();
    expect(onWindowChange).toHaveBeenCalledWith(30);

    expect(titleCaseFirstName('dhankar')).toBe('Dhankar');
    expect(istDatePlusDays(0)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('renders HomePage 7-day weekly board with dark hero and request tabs', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const today = istDatePlusDays(0);
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/auth/refresh')) {
        return Promise.resolve({ ok: false, status: 401, json: async () => ({}) });
      }
      if (u.includes('/requests') && u.includes('/matches')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ request_id: 1, matches: [] }),
        });
      }
      if (u.includes('/requests')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify([
              {
                id: 1,
                user_id: 1,
                community_id: 1,
                pickup_lat: 21.24,
                pickup_lng: 81.66,
                dropoff_lat: 21.19,
                dropoff_lng: 81.35,
                pickup_label: 'Telibandha, Raipur',
                dropoff_label: 'Sector 6, Bhilai',
                window_start_local: '08:30:00',
                window_min: 15,
                days_mask: 127,
                max_walk_m: 800,
                start_date: today,
                end_date: null,
                notify_on_match: true,
                non_smoking_only: true,
                category: 'general',
                active: true,
              },
            ]),
        });
      }
      return Promise.resolve({ ok: true, status: 200, text: async () => '[]' });
    });

    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter>
            <HomePage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Telibandha → Sector 6')).toBeInTheDocument();
    expect(screen.getAllByText('TODAY').length).toBeGreaterThan(0);
  });

  it('computes vehicle-type & CC pricing rates and badges cleanly', () => {
    expect(getSuggestedAndMaxRatePaise('motorcycle', 125)).toEqual({ suggested: 150, maxCap: 250 });
    expect(getSuggestedAndMaxRatePaise('motorcycle', 350)).toEqual({ suggested: 300, maxCap: 400 });
    expect(getSuggestedAndMaxRatePaise('suv', null)).toEqual({ suggested: 450, maxCap: 650 });
    expect(formatVehicleBadge('motorcycle', 125)).toBe('125cc Bike');
    expect(formatVehicleBadge('suv', null)).toBe('SUV');
  });
});

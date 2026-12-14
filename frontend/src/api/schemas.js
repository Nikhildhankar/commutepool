import { z } from 'zod';

export const LatLngSchema = z.object({
  lat: z.number(),
  lng: z.number(),
});

export const RoutePreviewSchema = z.object({
  distance_m: z.number(),
  duration_s: z.number(),
  geometry: z.array(LatLngSchema),
});

export const VehicleSchema = z.object({
  make: z.string(),
  colour: z.string(),
  plate: z.string(),
  seats: z.number(),
  vehicle_type: z.string().default('car'),
  engine_cc: z.number().nullable().optional(),
});

export const UserMeSchema = z.object({
  id: z.number(),
  community_id: z.number(),
  email: z.string().nullable(),
  name: z.string(),
  phone: z.string().nullable(),
  phone_verified_at: z.string().nullable().optional(),
  smoking_ok: z.boolean(),
  upi_id: z.string().nullable().optional(),
  trusted_contact_name: z.string().nullable().optional(),
  trusted_contact_phone: z.string().nullable().optional(),
  verified_at: z.string().nullable(),
  vehicle: VehicleSchema.nullable(),
});

export const UserPublicSchema = z.object({
  id: z.number(),
  display_name: z.string(),
  community_id: z.number(),
  vehicle_make: z.string().nullable(),
  vehicle_colour: z.string().nullable(),
  vehicle_type: z.string().nullable().optional(),
  engine_cc: z.number().nullable().optional(),
  smoking_ok: z.boolean(),
});

export const CommuteSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  community_id: z.number(),
  origin_lat: z.number(),
  origin_lng: z.number(),
  dest_lat: z.number(),
  dest_lng: z.number(),
  origin_label: z.string(),
  dest_label: z.string(),
  depart_local_time: z.string(),
  window_min: z.number(),
  days_mask: z.number(),
  seats: z.number(),
  max_detour_min: z.number(),
  start_date: z.string(),
  end_date: z.string().nullable(),
  smoking_ok: z.boolean(),
  category: z.string().default('general'),
  custom_rate_paise_per_km: z.number().nullable().optional(),
  vehicle_options: z.array(z.string()).optional().default([]),
  route_duration_s: z.number(),
  route_distance_m: z.number(),
  active: z.boolean(),
});

export const RequestSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  community_id: z.number(),
  pickup_lat: z.number(),
  pickup_lng: z.number(),
  dropoff_lat: z.number(),
  dropoff_lng: z.number(),
  pickup_label: z.string(),
  dropoff_label: z.string(),
  window_start_local: z.string(),
  window_min: z.number(),
  days_mask: z.number(),
  max_walk_m: z.number(),
  start_date: z.string(),
  end_date: z.string().nullable(),
  notify_on_match: z.boolean(),
  non_smoking_only: z.boolean(),
  category: z.string().default('general'),
  active: z.boolean(),
});

export const MatchItemSchema = z.object({
  commute_id: z.number(),
  driver: UserPublicSchema,
  category: z.string().default('general'),
  depart_local_time: z.string(),
  days_mask: z.number(),
  seats_left_min: z.number(),
  meeting_mode: z.enum(['door', 'route']),
  detour_min: z.number(),
  walk_m: z.number(),
  time_diff_min: z.number(),
  score: z.number(),
  reason: z.string(),
  estimated_cost_share_paise: z.number(),
  rate_paise_per_km: z.number().optional().default(250),
  vehicle_options: z.array(z.string()).optional().default([]),
  driver_origin_approx: LatLngSchema,
  driver_dest_approx: LatLngSchema,
  meeting_pickup_approx: LatLngSchema,
  meeting_dropoff_approx: LatLngSchema,
  trimmed_route: z.array(LatLngSchema),
  available_dates: z.array(
    z.object({
      ride_id: z.number(),
      ride_date: z.string(),
      seats_left: z.number(),
    })
  ),
  options: z.array(
    z.object({
      mode: z.enum(['door', 'route']),
      detour_min: z.number(),
      walk_m: z.number(),
      time_diff_min: z.number(),
      score: z.number(),
    })
  ),
});

export const MatchListSchema = z.object({
  request_id: z.number(),
  matches: z.array(MatchItemSchema),
});

export const BookingOutSchema = z.object({
  id: z.number(),
  request_group_id: z.string(),
  ride_id: z.number(),
  ride_date: z.string().nullable(),
  rider_id: z.number(),
  rider_request_id: z.number(),
  meeting_mode: z.string(),
  status: z.string(),
  cost_share_paise: z.number(),
  message: z.string().nullable(),
  decision_reason: z.string().nullable(),
  created_at: z.string(),
  decided_at: z.string().nullable(),
});

export const RequestGroupSchema = z.object({
  request_group_id: z.string(),
  commute_id: z.number(),
  bookings: z.array(BookingOutSchema),
});

export const MyRideItemSchema = z.object({
  booking_id: z.number(),
  request_group_id: z.string(),
  commute_id: z.number(),
  ride_id: z.number(),
  ride_date: z.string(),
  depart_local_time: z.string(),
  origin_label: z.string(),
  dest_label: z.string(),
  role: z.string(),
  other_user: UserPublicSchema,
  status: z.string(),
  meeting_mode: z.string(),
  cost_share_paise: z.number(),
});

export const BookingDetailSchema = z.object({
  id: z.number(),
  request_group_id: z.string(),
  commute_id: z.number(),
  ride_id: z.number(),
  ride_date: z.string(),
  depart_local_time: z.string(),
  status: z.string(),
  meeting_mode: z.string(),
  cost_share_paise: z.number(),
  cost_disclaimer: z.string(),
  details_revealed: z.boolean(),
  other_user: UserPublicSchema,
  other_user_full_name: z.string().nullable(),
  other_user_phone: z.string().nullable(),
  driver_upi_id: z.string().nullable().optional(),
  trip_status: z.string().default('scheduled'),
  vehicle_plate: z.string().nullable(),
  vehicle_make: z.string().nullable(),
  vehicle_colour: z.string().nullable(),
  pickup_approx: LatLngSchema,
  dropoff_approx: LatLngSchema,
  pickup_exact: LatLngSchema.nullable(),
  dropoff_exact: LatLngSchema.nullable(),
  message: z.string().nullable(),
  decision_reason: z.string().nullable(),
});

export const NotificationSchema = z.object({
  id: z.number(),
  type: z.string(),
  payload: z.record(z.unknown()),
  read_at: z.string().nullable(),
  created_at: z.string(),
});

export const BlockSchema = z.object({
  blocked_id: z.number(),
  display_name: z.string(),
  created_at: z.string(),
});

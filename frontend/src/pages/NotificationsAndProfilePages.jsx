import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useId, useState } from 'react';
import { z } from 'zod';
import { apiFetch } from '../api/client.js';
import { BlockSchema, NotificationSchema } from '../api/schemas.js';
import { ConfirmDialog, EmptyState, ErrorBanner } from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';

/** S11: Notifications */
export function NotificationsPage() {
  const qc = useQueryClient();
  const notifsQ = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/notifications', { schema: z.array(NotificationSchema) }),
  });

  const markAll = useMutation({
    mutationFn: () => apiFetch('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const items = notifsQ.data || [];

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-slate-900">{strings.notifications.title}</h1>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => markAll.mutate()}
            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
          >
            {strings.notifications.markAllRead}
          </button>
        )}
      </div>

      {notifsQ.error && (
        <ErrorBanner message={notifsQ.error.message} onRetry={() => notifsQ.refetch()} />
      )}

      {notifsQ.isLoading ? (
        <p className="text-sm text-slate-500">Loading notifications…</p>
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} message={strings.notifications.empty} />
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <div
              key={n.id}
              className={`rounded-xl border p-3.5 text-sm ${
                n.read_at ? 'bg-white border-slate-200' : 'bg-emerald-50/60 border-emerald-200'
              }`}
            >
              <p className="font-semibold text-slate-900 capitalize">{n.type.replace('_', ' ')}</p>
              <p className="text-xs text-slate-500 mt-0.5">{n.created_at.slice(0, 16)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** S12: Profile & Safety */
export function ProfilePage() {
  const { user, logout, refreshMe } = useAuth();
  const qc = useQueryClient();
  const nameId = useId();
  const phoneId = useId();
  const makeId = useId();
  const colourId = useId();
  const plateId = useId();
  const seatsId = useId();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [smokingOk, setSmokingOk] = useState(Boolean(user?.smoking_ok));

  const [make, setMake] = useState(user?.vehicle?.make || '');
  const [colour, setColour] = useState(user?.vehicle?.colour || '');
  const [plate, setPlate] = useState(user?.vehicle?.plate || '');
  const [seats, setSeats] = useState(user?.vehicle?.seats || 4);

  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const blocksQ = useQuery({
    queryKey: ['blocks'],
    queryFn: () => apiFetch('/blocks', { schema: z.array(BlockSchema) }),
  });

  const saveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    try {
      await apiFetch('/me', {
        method: 'PATCH',
        body: { name, phone: phone || null, smoking_ok: smokingOk },
      });
      await refreshMe();
      setSavedMsg('Profile saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const saveVehicle = async (e) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    try {
      await apiFetch('/me/vehicle', {
        method: 'PUT',
        body: { make, colour, plate, seats: Number(seats) },
      });
      await refreshMe();
      setSavedMsg('Vehicle saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const unblock = async (uid) => {
    setError('');
    try {
      await apiFetch(`/blocks/${uid}`, { method: 'DELETE' });
      qc.invalidateQueries({ queryKey: ['blocks'] });
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteAccount = async () => {
    setConfirmDelete(false);
    setError('');
    try {
      await apiFetch('/me', { method: 'DELETE' });
      await logout();
    } catch (err) {
      setError(err.message);
    }
  };

  const domain = user?.email?.split('@')[1] || '';

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{strings.profile.title}</h1>
          {domain && (
            <span className="inline-block mt-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              Verified: @{domain}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={logout}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {strings.auth.logout}
        </button>
      </div>

      <ErrorBanner message={error} />
      {savedMsg && <p className="text-xs font-medium text-emerald-800">{savedMsg}</p>}

      <form onSubmit={saveProfile} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Your details</h2>
        <div>
          <label htmlFor={nameId} className="block text-xs font-medium text-slate-700 mb-1">
            Name
          </label>
          <input
            id={nameId}
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor={phoneId} className="block text-xs font-medium text-slate-700 mb-1">
            Phone
          </label>
          <input
            id={phoneId}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <p className="mt-1 text-xs text-slate-500">{strings.profile.phoneNote}</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={smokingOk}
            onChange={(e) => setSmokingOk(e.target.checked)}
            className="accent-emerald-700"
          />
          Smoking ok
        </label>
        <button
          type="submit"
          className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
        >
          {strings.profile.saveProfile}
        </button>
      </form>

      <form onSubmit={saveVehicle} className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Vehicle (drivers)</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={makeId} className="block text-xs font-medium text-slate-700 mb-1">
              Make & model
            </label>
            <input
              id={makeId}
              type="text"
              placeholder="e.g. Swift"
              required
              value={make}
              onChange={(e) => setMake(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={colourId} className="block text-xs font-medium text-slate-700 mb-1">
              Colour
            </label>
            <input
              id={colourId}
              type="text"
              placeholder="e.g. White"
              required
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={plateId} className="block text-xs font-medium text-slate-700 mb-1">
              Number plate
            </label>
            <input
              id={plateId}
              type="text"
              placeholder="CG 07 AB 1234"
              required
              value={plate}
              onChange={(e) => setPlate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={seatsId} className="block text-xs font-medium text-slate-700 mb-1">
              Total seats
            </label>
            <input
              id={seatsId}
              type="number"
              min={2}
              max={7}
              required
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
        >
          {strings.profile.saveVehicle}
        </button>
      </form>

      <section className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">{strings.profile.blockedUsers}</h2>
        {(blocksQ.data || []).length === 0 ? (
          <p className="text-xs text-slate-500">No blocked users.</p>
        ) : (
          blocksQ.data.map((b) => (
            <div key={b.blocked_id} className="flex items-center justify-between text-sm">
              <span>{b.display_name}</span>
              <button
                type="button"
                onClick={() => unblock(b.blocked_id)}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                {strings.profile.unblock}
              </button>
            </div>
          ))
        )}
      </section>

      <button
        type="button"
        onClick={() => setConfirmDelete(true)}
        className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer"
      >
        {strings.profile.deleteAccount}
      </button>

      <ConfirmDialog
        open={confirmDelete}
        title={strings.profile.deleteAccount}
        message={strings.profile.deleteConfirm}
        confirmLabel={strings.profile.deleteAccount}
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={deleteAccount}
      />
    </div>
  );
}

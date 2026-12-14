// LINELESS client wiring (supabase-js v2). Drop into your React + Vite app, e.g. src/lib/lineless.js
// npm i @supabase/supabase-js   ·   .env: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (the anon key is safe in the browser; RLS protects data)
import { createClient } from '@supabase/supabase-js'

export const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)

// ── auth ──
export const signUp = (email, password) => sb.auth.signUp({ email, password })
export const signIn = (email, password) => sb.auth.signInWithPassword({ email, password })
export const signOut = () => sb.auth.signOut()
export const isAdmin = async () => (await sb.rpc('is_admin')).data === true

// ── queue ──
export const listEstablishments = (category) =>
  sb.from('establishments').select('*, services(id,name)').eq('category', category)
export const queueStats = (id) => sb.from('queue_stats').select('*').eq('establishment_id', id).single()
export const takeToken = (establishmentId, serviceId, party = 1, guest = null) =>
  sb.rpc('take_token', { p_establishment: establishmentId, p_service: serviceId, p_party: party, p_guest: guest })
export const cancelToken = (tokenId) => sb.rpc('cancel_token', { p_token: tokenId })
export const myTokens = () => sb.rpc('my_tokens')   // label, ahead, est_wait_minutes, now_serving_label

// Live tracker: refetch my_tokens() whenever the queue moves.
// establishments.queue_version changes on every token change, so every customer is notified.
export function watchMyQueue(onChange) {
  const refresh = async () => onChange((await myTokens()).data ?? [])
  const ch = sb.channel('queue')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'establishments' }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tokens' }, refresh)
    .subscribe()
  refresh()
  return () => sb.removeChannel(ch)
}

// Notifications: derive from the same data (ahead <= 3, status === 'serving').
export function shouldNotify(t, seen) {
  if (t.status === 'serving' && !seen.has(t.id + ':turn')) { seen.add(t.id + ':turn'); return "It's your turn!" }
  if (t.status === 'waiting' && t.ahead <= 3 && !seen.has(t.id + ':close')) { seen.add(t.id + ':close'); return `Only ${t.ahead} ahead of you.` }
  return null
}

// ── admin ──
export const callNext = (est) => sb.rpc('call_next', { p_establishment: est })
export const skipCurrent = (est) => sb.rpc('skip_current', { p_establishment: est })
export const issueWalkin = (est, name) => sb.rpc('issue_walkin', { p_establishment: est, p_guest: name })
export const setPaused = (est, paused) => sb.from('establishments').update({ queue_paused: paused }).eq('id', est)
export const setCounters = (est, n) => sb.from('establishments').update({ counters: n }).eq('id', est)

// ── parking ──
export const nearbyParking = (lat, lng, radius = 2000) =>
  sb.rpc('nearby_facilities', { p_lat: lat, p_lng: lng, p_radius_m: radius })
export const facilitySlots = async (facilityId) => {
  const r = await sb.from('parking_slots').select('*').eq('facility_id', facilityId)
  r.data?.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
  return r
}
export const reserveSlots = (facilityId, slotIds, vehicle) =>
  sb.rpc('reserve_slots', { p_facility: facilityId, p_slots: slotIds, p_vehicle: vehicle })
export const releaseReservation = (id) => sb.rpc('release_reservation', { p_id: id })

export function watchSlots(facilityId, onChange) {
  const ch = sb.channel('slots-' + facilityId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'parking_slots', filter: `facility_id=eq.${facilityId}` }, onChange)
    .subscribe()
  return () => sb.removeChannel(ch)
}

import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { sb, nearbyParking, facilitySlots, reserveSlots, releaseReservation, watchSlots } from './lib/lineless'

function Map({ center, items, activeId, onPick }) {
  const el = useRef(), map = useRef(), layer = useRef()
  useEffect(() => {
    map.current = L.map(el.current).setView(center, 15)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    return () => map.current.remove()
  }, [])
  useEffect(() => {
    map.current.setView(center); layer.current.clearLayers()
    L.circleMarker(center, { radius: 8, color: '#160807', fillOpacity: 1 }).bindTooltip('Your destination').addTo(layer.current)
    items.forEach(f => L.circleMarker([f.lat, f.lng], { radius: 11, color: '#160807', fillColor: f.facility_id === activeId ? '#160807' : '#FFF2D9', fillOpacity: 1 })
      .on('click', () => onPick(f)).bindTooltip(`${f.distance_m} m`, { permanent: true, direction: 'bottom' }).bindPopup(`${f.name} · ${f.available} free`).addTo(layer.current))
  }, [center, items, activeId])
  return <div ref={el} className="h-72 border-2 border-ink" aria-label="Map of nearby parking" />
}

function SchematicMap({ center, items, activeId, onPick, dest }) {
  const R = 6371000, rad = Math.PI / 180
  const pts = items.map(f => ({ f, dx: (f.lng - center[1]) * rad * R * Math.cos(center[0] * rad), dy: -(f.lat - center[0]) * rad * R }))
  const k = 95 / Math.max(1, ...pts.map(p => Math.hypot(p.dx, p.dy)))
  const clamp = (v) => Math.min(275, Math.max(25, v))
  return (<svg viewBox="0 0 300 300" className="w-full bg-cream border-2 border-ink" role="img" aria-label="Schematic map of nearby parking facilities">
    <path d="M0 150H300M150 0V300" stroke="#160807" opacity=".3" />
    {pts.map(({ f, dx, dy }) => { const x = clamp(150 + dx * k), y = clamp(150 + dy * k), on = f.facility_id === activeId
      return (<g key={f.facility_id} className="cursor-pointer" role="button" tabIndex={0} aria-label={`${f.name}, ${f.distance_m} metres`} onClick={() => onPick(f)} onKeyDown={e => e.key === 'Enter' && onPick(f)}>
        <line x1="150" y1="150" x2={x} y2={y} stroke="#160807" strokeDasharray="3 3" />
        <rect x={x - 13} y={y - 13} width="26" height="26" fill={on ? '#160807' : '#FFF2D9'} stroke="#160807" strokeWidth="2" />
        <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={on ? '#FFF2D9' : '#160807'}>P</text>
        <text x={x} y={y + 28} textAnchor="middle" fontSize="10" fontWeight="800" fill="#160807">{f.distance_m} m</text></g>) })}
    <circle cx="150" cy="150" r="9" fill="#160807" />
    <text x="164" y="154" fontSize="10" fontWeight="800" fill="#160807">{(dest || 'DESTINATION').toUpperCase().slice(0, 16)}</text></svg>)
}

export default function Parking({ user, ask }) {
  const [dest, setDest] = useState(''), [veh, setVeh] = useState('Car'), [need, setNeed] = useState(2)
  const [view, setView] = useState('schematic')
  const [center, setCenter] = useState([51.5074, -0.1278]), [fac, setFac] = useState([]), [active, setActive] = useState(null)
  const [slots, setSlots] = useState([]), [pick, setPick] = useState([]), [mine, setMine] = useState([]), [msg, setMsg] = useState('')

  useEffect(() => { nearbyParking(center[0], center[1], 20000).then(({ data }) => { setFac(data ?? []); setActive(data?.[0] ?? null) }) }, [])  // demo area shown until you search
  const search = async () => {
    const r = await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(dest))).json()
    if (!r[0]) return setMsg('Destination not found.')
    const c = [+r[0].lat, +r[0].lon]; setCenter(c); setMsg('')
    const { data } = await nearbyParking(c[0], c[1], 3000); setFac(data ?? []); setActive(data?.[0] ?? null)
  }
  const loadSlots = async () => { if (active) setSlots((await facilitySlots(active.facility_id)).data ?? []) }
  const loadMine = async () => { if (user) setMine((await sb.from('parking_reservations').select('*, parking_slots(label)').eq('user_id', user.id).eq('status', 'active')).data ?? []) }
  useEffect(() => { setPick([]); loadSlots(); if (!active) return; return watchSlots(active.facility_id, loadSlots) }, [active?.facility_id])
  useEffect(() => { loadMine() }, [user])

  const count = (s) => slots.filter(x => x.status === s).length
  const toggle = (s) => s.status === 'available' && setPick(p => p.includes(s.id) ? p.filter(x => x !== s.id) : p.length < need ? [...p, s.id] : p)
  const reserve = async () => {
    if (!user) return ask()
    const { error } = await reserveSlots(active.facility_id, pick, veh)
    setMsg(error ? error.message : 'Reserved. Your spaces are held for 30 minutes.'); setPick([]); loadSlots(); loadMine()
  }
  const colour = { available: 'bg-green-400', occupied: 'bg-red-500', reserved: 'bg-yellow-400' }
  const myIds = new Set(mine.map(r => r.slot_id))
  const cls = (s) => pick.includes(s.id) ? 'bg-ink text-cream' : s.status === 'reserved' && myIds.has(s.id) ? 'bg-ink text-yellow-300' : colour[s.status]

  return (<section id="parking" className="bg-or border-b-2 border-ink py-16"><div className="max-w-6xl mx-auto px-5">
    <div className="flex justify-between items-end flex-wrap gap-3 border-b-2 border-ink pb-3 mb-6">
      <h2 className="h text-6xl md:text-8xl">Find your<br />space.</h2>
      <small className="text-xs font-extrabold tracking-widest">02 / SMART PARKING · <span className="border-2 border-dashed border-ink px-2 py-0.5">LIVE DATA · SCHEMATIC MAP</span></small></div>
    <div className="grid sm:grid-cols-4 gap-3 items-end">
      <label className="lbl sm:col-span-2">Destination<input className="inp" value={dest} onChange={e => setDest(e.target.value)} placeholder="Where are you headed?" /></label>
      <label className="lbl">Vehicle<select className="inp" value={veh} onChange={e => setVeh(e.target.value)}>{['Car', 'Motorbike', 'EV', 'Van'].map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="lbl">Spaces required<input className="inp" type="number" min="1" max="6" value={need} onChange={e => { setNeed(Math.min(6, Math.max(1, +e.target.value || 1))); setPick([]) }} /></label>
    </div>
    <button className="btn mt-3" onClick={search} disabled={!dest}>FIND PARKING</button> {msg && <span role="status" className="font-bold ml-3">{msg}</span>}
    <p className="text-xs font-extrabold tracking-widest mt-6 mb-2">NEARBY FACILITIES <span className="font-normal opacity-70">(showing a demo area until you search)</span></p>
    <div className="flex flex-wrap gap-2">{fac.map(f => <button key={f.facility_id} className="chip" aria-pressed={f.facility_id === active?.facility_id} onClick={() => setActive(f)}>{f.name} · {f.distance_m} m</button>)}
      {!fac.length && <p className="font-bold">No parking facilities found yet. In Supabase, make your account admin and run seed_demo.sql, then reload.</p>}</div>
    <div className="grid grid-cols-2 md:grid-cols-5 border-2 border-ink bg-cream my-5">{[['TOTAL CAPACITY', slots.length], ['OCCUPIED', count('occupied')], ['RESERVED', count('reserved')], ['AVAILABLE', count('available')], ['SPACES REQUIRED', need]].map(([k, v]) =>
      <div key={k} className="p-3 border-r-2 last:border-0 border-ink"><span className="block text-[11px] font-extrabold tracking-widest">{k}</span><b className="h text-5xl">{v}</b></div>)}</div>
    <div className="grid lg:grid-cols-[1.3fr_1fr] gap-5">
      <div className="bg-cream border-2 border-ink p-4">
        <div className="flex justify-between text-[11px] font-extrabold tracking-widest"><span>→ ENTRY</span><span>{active?.name.toUpperCase()}</span></div>
        <div className="grid grid-cols-10 gap-1 my-2">{slots.map(s => <button key={s.id} disabled={s.status !== 'available'} onClick={() => toggle(s)} aria-label={`Slot ${s.label} ${s.status}`}
          className={`aspect-square border-2 border-ink text-[9px] font-bold disabled:cursor-not-allowed ${cls(s)}`}>{s.label}</button>)}</div>
        <div className="flex justify-between text-[11px] font-extrabold tracking-widest"><span>EXIT →</span><span>{pick.length}/{need} SELECTED</span></div>
        <div className="flex flex-wrap gap-4 text-xs font-extrabold mt-3">{[['bg-green-400', 'AVAILABLE'], ['bg-red-500', 'OCCUPIED'], ['bg-yellow-400', 'RESERVED'], ['bg-ink', 'YOURS']].map(([c, l]) => <span key={l}><i className={`inline-block w-3 h-3 border-2 border-ink align-[-2px] mr-1.5 ${c}`} />{l}</span>)}</div>
        <button className="btn mt-4" disabled={pick.length !== need || !active} onClick={reserve}>RESERVE {need} SPACE{need > 1 ? 'S' : ''}</button>
        {mine.length > 0 && <div className="mt-4 border-t-2 border-ink pt-3"><b className="text-xs tracking-widest">MY RESERVATIONS</b>{mine.map(r => <p key={r.id} className="text-sm my-1">Slot {r.parking_slots?.label} · {r.vehicle_type} <button className="btn btn-alt !py-0.5 ml-2" onClick={async () => { await releaseReservation(r.id); loadMine(); loadSlots() }}>RELEASE</button></p>)}</div>}
      </div>
      <div>{view === 'schematic' ? <SchematicMap center={center} items={fac} activeId={active?.facility_id} onPick={setActive} dest={dest} /> : <Map center={center} items={fac} activeId={active?.facility_id} onPick={setActive} />}
        <p className="text-xs mt-2 opacity-80">{view === 'schematic' ? 'Schematic map: distances are measured from your destination. Click a pin to switch garage. ' : 'Street map © OpenStreetMap contributors. '}
          <button className="underline font-bold" onClick={() => setView(view === 'schematic' ? 'street' : 'schematic')}>{view === 'schematic' ? 'Switch to street map' : 'Switch to schematic'}</button></p></div>
    </div>
    <h3 className="text-xs font-extrabold tracking-widest mt-10 mb-3">HOW PARKING WORKS</h3>
    <div className="grid md:grid-cols-3 border-2 border-ink bg-cream">{[['01', 'Enter destination', 'Tell us where you are going and what you drive.'], ['02', 'Pick your slots', 'See live availability and choose exact spaces.'], ['03', 'Drive straight in', 'Your reserved space is held for you. No circling.']].map(([n, t, d]) =>
      <div key={n} className="p-5 border-b-2 md:border-b-0 md:border-r-2 last:border-0 border-ink"><b className="h text-5xl">{n}</b><h4 className="h text-2xl my-1">{t}</h4>{d}</div>)}</div>
  </div></section>)
}

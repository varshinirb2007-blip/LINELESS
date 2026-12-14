import { useEffect, useState } from 'react'
import { sb, facilitySlots } from './lib/lineless'
const CATS = ['Hospitals', 'Restaurants', 'Banks', 'Government offices', 'Shopping centres', 'Salons', 'Other services']

export function Register({ user, onDone }) {
  const [f, setF] = useState({ name: '', category: CATS[0], area: '', prefix: '', counters: 1, avg: 5, services: '' }), [msg, setMsg] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const go = async () => {
    if (!f.name.trim()) return setMsg('Enter a name.')
    const { data, error } = await sb.from('establishments').insert({ owner_id: user.id, name: f.name.trim(), category: f.category, area: f.area,
      prefix: (f.prefix || f.name)[0].toUpperCase(), counters: +f.counters, avg_service_minutes: +f.avg }).select().single()
    if (error) return setMsg(error.message)
    const sv = f.services.split(',').map(s => s.trim()).filter(Boolean)
    if (sv.length) await sb.from('services').insert(sv.map(name => ({ establishment_id: data.id, name })))
    setMsg('Registered.'); onDone?.()
  }
  return (<div className="card mt-8"><h3 className="h text-3xl mb-3">Register establishment</h3>
    <div className="grid sm:grid-cols-3 gap-3">
      <label className="lbl">Name<input className="inp" value={f.name} onChange={set('name')} /></label>
      <label className="lbl">Category<select className="inp" value={f.category} onChange={set('category')}>{CATS.map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="lbl">Area<input className="inp" value={f.area} onChange={set('area')} /></label>
      <label className="lbl">Token letter<input className="inp" maxLength={1} value={f.prefix} onChange={set('prefix')} /></label>
      <label className="lbl">Counters<input className="inp" type="number" min="1" value={f.counters} onChange={set('counters')} /></label>
      <label className="lbl">Avg minutes per customer<input className="inp" type="number" min="1" value={f.avg} onChange={set('avg')} /></label>
      <label className="lbl sm:col-span-3">Services / departments (comma separated)<input className="inp" value={f.services} onChange={set('services')} placeholder="General, Billing, Returns" /></label></div>
    <button className="btn mt-3" onClick={go}>REGISTER</button> {msg && <span role="status" className="font-bold ml-2">{msg}</span>}</div>)
}

export function ParkingAdmin({ user }) {
  const [facs, setFacs] = useState([]), [id, setId] = useState(''), [slots, setSlots] = useState([]), [msg, setMsg] = useState(''), [nf, setNf] = useState({ name: '', address: '', n: 20 })
  const loadF = async () => { const { data } = await sb.from('parking_facilities').select('*').eq('owner_id', user.id); setFacs(data ?? []); if (!id && data?.[0]) setId(data[0].id) }
  const loadS = async () => { if (id) setSlots((await facilitySlots(id)).data ?? []) }
  useEffect(() => { loadF() }, [])
  useEffect(() => { loadS(); if (!id) return
    const ch = sb.channel('padmin-' + id).on('postgres_changes', { event: '*', schema: 'public', table: 'parking_slots', filter: `facility_id=eq.${id}` }, loadS).subscribe()
    return () => sb.removeChannel(ch) }, [id])
  const c = (s) => slots.filter(x => x.status === s).length
  const next = () => slots.reduce((m, s) => Math.max(m, parseInt(s.label) || 0), 0) + 1
  const toggle = async (s) => { if (s.status === 'reserved') return setMsg('Reserved by a customer. They or you can release it from the reservation.')
    await sb.from('parking_slots').update({ status: s.status === 'available' ? 'occupied' : 'available' }).eq('id', s.id) }
  const add = async () => { const st = next(); const { error } = await sb.from('parking_slots').insert(Array.from({ length: 10 }, (_, i) => ({ facility_id: id, label: String(st + i) }))); setMsg(error?.message ?? ''); loadS() }
  const remove = async () => { const ids = [...slots].reverse().filter(s => s.status === 'available').slice(0, 10).map(s => s.id)
    if (!ids.length) return setMsg('No free slots to remove.'); const { error } = await sb.from('parking_slots').delete().in('id', ids); setMsg(error?.message ?? ''); loadS() }
  const create = async () => {
    const r = await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(nf.address))).json()
    if (!r[0]) return setMsg('Address not found.')
    const { data, error } = await sb.from('parking_facilities').insert({ owner_id: user.id, name: nf.name, address: nf.address, lat: +r[0].lat, lng: +r[0].lon }).select().single()
    if (error) return setMsg(error.message)
    await sb.from('parking_slots').insert(Array.from({ length: +nf.n }, (_, i) => ({ facility_id: data.id, label: String(i + 1) })))
    setMsg('Facility created.'); setId(data.id); loadF()
  }
  return (<div className="card mt-8"><h3 className="h text-3xl mb-3">Parking management</h3>
    {facs.length > 0 && <><label className="lbl max-w-sm">Facility<select className="inp" value={id} onChange={e => setId(e.target.value)}>{facs.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
      <p className="my-3">Capacity <b>{slots.length}</b> · Occupied <b>{c('occupied')}</b> · Reserved <b>{c('reserved')}</b> · Available <b>{c('available')}</b></p>
      <div className="flex gap-2 mb-3"><button className="btn btn-alt" onClick={add}>+10 SLOTS</button><button className="btn btn-alt" onClick={remove}>−10 FREE SLOTS</button></div>
      <p className="text-xs font-bold tracking-widest mb-1">CLICK A SLOT TO MARK IT OCCUPIED / AVAILABLE</p>
      <div className="grid grid-cols-10 gap-1 max-w-xl">{slots.map(s => <button key={s.id} onClick={() => toggle(s)} className={`aspect-square border-2 border-ink text-[9px] font-bold ${s.status === 'available' ? 'bg-green-400' : s.status === 'occupied' ? 'bg-red-500' : 'bg-yellow-400'}`}>{s.label}</button>)}</div></>}
    <h4 className="text-xs font-extrabold tracking-widest mt-6 mb-2">ADD A FACILITY</h4>
    <div className="grid sm:grid-cols-4 gap-3 items-end">
      <label className="lbl">Name<input className="inp" value={nf.name} onChange={e => setNf({ ...nf, name: e.target.value })} /></label>
      <label className="lbl sm:col-span-2">Address<input className="inp" value={nf.address} onChange={e => setNf({ ...nf, address: e.target.value })} /></label>
      <label className="lbl">Slots<input className="inp" type="number" min="1" max="500" value={nf.n} onChange={e => setNf({ ...nf, n: e.target.value })} /></label></div>
    <button className="btn mt-3" disabled={!nf.name || !nf.address} onClick={create}>CREATE FACILITY</button> {msg && <p role="status" className="font-bold mt-2">{msg}</p>}</div>)
}

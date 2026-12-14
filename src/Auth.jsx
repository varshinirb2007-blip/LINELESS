import { useState } from 'react'
import { signIn, signUp } from './lib/lineless'
export default function Auth({ onClose }) {
  const [mode, setMode] = useState('in'), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [msg, setMsg] = useState('')
  const go = async (e) => { e.preventDefault()
    const { error } = await (mode === 'in' ? signIn(email, pw) : signUp(email, pw))
    if (error) setMsg(error.message); else if (mode === 'up') setMsg('Check your email to confirm, then log in.'); else onClose() }
  return (<div className="fixed inset-0 bg-ink/70 z-30 grid place-items-center p-4" role="dialog" aria-modal="true">
    <form onSubmit={go} className="bg-cream border-2 border-ink p-6 w-full max-w-sm space-y-3">
      <h3 className="h text-4xl">{mode === 'in' ? 'Log in' : 'Sign up'}</h3>
      <label className="lbl">Email<input className="inp" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="lbl">Password<input className="inp" type="password" minLength={6} required value={pw} onChange={e => setPw(e.target.value)} /></label>
      {msg && <p role="alert" className="text-sm font-semibold">{msg}</p>}
      <button className="btn">{mode === 'in' ? 'LOG IN' : 'CREATE ACCOUNT'}</button>{' '}
      <button type="button" className="btn btn-alt" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'NEW HERE?' : 'HAVE AN ACCOUNT?'}</button>{' '}
      <button type="button" className="btn btn-alt" onClick={onClose}>CLOSE</button>
    </form></div>)
}

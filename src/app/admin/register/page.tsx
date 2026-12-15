'use client';

import Link from 'next/link';
import {createClient} from '@supabase/supabase-js';
import {useState, type FormEvent} from 'react';

// Keep sign-up separate from any manager session on this device.
const registration = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  {auth:{storageKey:'kcc-registration', persistSession:false, autoRefreshToken:false, detectSessionInUrl:false}}
);

const input = 'mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100';

export default function Register() {
  const [visible,setVisible]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState('');

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    const values=new FormData(form);
    const email=String(values.get('email')).trim();
    const password=String(values.get('password'));
    if(password!==values.get('confirmation')){
      setError('Passwords do not match. Please re-enter the second password.');
      form.querySelector<HTMLInputElement>('#confirmation')?.focus();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const {data,error}=await registration.auth.signUp({
        email,password,options:{emailRedirectTo:window.location.origin+'/admin'}
      });
      if(error){
        if(error.code==='signup_disabled')setError('Registration is disabled. Contact your mailroom administrator.');
        else if(error.code==='weak_password')setError(error.message);
        else if(error.status===429)setError('Too many attempts. Please wait before trying again.');
        else if(error.code==='user_already_exists')setResult('Check your inbox for a confirmation link. If you already have an account, you can sign in.');
        else setError('Unable to register. Check your email address and try again or contact your administrator.');
        return;
      }
      form.reset();
      setResult(data.session ? 'Account created. You can sign in once your administrator grants manager access.' :
        'Check your inbox for a confirmation link. If you already have an account, you can sign in.');
    } catch {
      setError('Could not reach the registration service. Check your connection and try again.');
    } finally {setBusy(false);}
  }

  return <main className="grid min-h-dvh place-items-center bg-[#f4f7fb] px-4 py-8 text-slate-900">
    <section className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
      <header className="flex items-center gap-3 bg-[#172f49] px-6 py-4 font-semibold text-white">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5"/></svg>
        KCC Mailroom
      </header>
      <div className="space-y-4 p-6">
        <h1 className="text-2xl font-semibold tracking-tight">{result?'Next steps':'Create an account'}</h1>
        {result && <p role="status" className="text-sm text-slate-700">{result}</p>}
        <p className="text-sm leading-relaxed text-slate-600">A mailroom administrator must grant manager access separately. Employees can keep using the mailroom without an account.</p>
        {!result && <form method="post" onSubmit={submit}>
          <fieldset disabled={busy} className="space-y-4 text-sm font-medium">
            <label className="block">Email address
              <input name="email" type="email" autoComplete="email" required className={input}/>
            </label>
            <label className="block">Password
              <input name="password" type={visible?'text':'password'} autoComplete="new-password" minLength={12} required aria-describedby="password-help" className={input}/>
              <span id="password-help" className="mt-1 block text-xs font-normal text-slate-500">Use at least 12 characters.</span>
            </label>
            <label className="block">Confirm password
              <input id="confirmation" name="confirmation" type={visible?'text':'password'} autoComplete="new-password" required className={input} onChange={()=>setError('')}/>
            </label>
            <label className="flex items-center gap-2 font-normal"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>Show passwords</label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button type="submit" className="w-full rounded-lg bg-blue-700 py-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{busy?'Creating account…':'Create account'}</button>
          </fieldset>
        </form>}
        <Link href="/admin" className="block text-center text-sm font-semibold text-blue-700 hover:underline">Back to manager sign-in</Link>
      </div>
    </section>
  </main>;
}

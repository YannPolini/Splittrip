import Image from "next/image";
import { useState, type ReactNode } from "react";
import type { LoginProps } from "./auth-screen";
import { LineIcon } from "./line-icon";

export function PasswordInput({ id, value, onChange, newPassword = false, label = "password" }: {
  id: string; value: string; onChange: (value: string) => void; newPassword?: boolean; label?: string;
}) {
  const [visible, setVisible] = useState(false);
  return <div className="login-password"><input id={id} name={id} type={visible ? "text" : "password"}
    autoComplete={newPassword ? "new-password" : "current-password"} value={value} onChange={event => onChange(event.target.value)}
    minLength={newPassword ? 8 : undefined} required maxLength={128} />
    <button type="button" aria-label={(visible ? "Hide " : "Show ") + label} aria-controls={id}
      onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button></div>;
}

type PostcardProps = { title: string; description: string; countryside?: boolean; children: ReactNode };
export function AuthPostcard({ title, description, countryside, children }: PostcardProps) {
  return <main className={countryside ? "login-desk login-setup" : "login-desk"}>
    <div className="login-mail">
      <figure className="login-print">
        <div className="login-print-face">
          <div className="login-print-type">
            <Image unoptimized loading="eager" className="login-wordmark" src="/splittrip-wordmark.png" alt="Splittrip" width="624" height="176" />
            <p>Put it on <br />the trip.</p>
          </div>
          <div className="login-coast" role="img" aria-label={countryside ? "Illustrated countryside with sunlit hills and cypress trees" : "Illustrated coast with sailboats and a striped beach umbrella"} />
        </div>
      </figure>
      <section className="login-address" aria-labelledby="login-title">
        <div className="login-postage" aria-hidden="true"><i /><span /></div>
        <div className="login-message">
          <header><h1 id="login-title">{title}</h1>
            <p>{description}</p></header>
          {children}
        </div>
      </section>
    </div>
  </main>;
}

export function LoginPostcard({ name, password, setName, setPassword, busy, error, submit, registration, setup }: LoginProps) {
  return <AuthPostcard countryside={!!setup} title={setup ? "Set up Splittrip." : "Welcome back."}
    description={setup ? "Create your administrator account to start inviting travelers." : "Sign in to your trips."}>
    <form onSubmit={event => { event.preventDefault(); void submit(); }}>
      {setup && <div className="setup-code">
        <label htmlFor="host-code">Host setup code</label>
        <input id="host-code" type="password" name="setup-code" autoComplete="off" autoCapitalize="none" spellCheck={false}
          value={setup.code} onChange={event => setup.setCode(event.target.value)} required />
        <details><summary>Where do I find this?</summary>
          <p>Use the code saved in your host’s <code>SPLITTRIP_INITIAL_PASSWORD</code> setting.</p></details>
      </div>}
      <label htmlFor="trip-login-name">{setup ? "Admin username" : "Username"}</label>
      <input id="trip-login-name" name="username" value={name} onChange={event => setName(event.target.value)}
        autoComplete="username" autoCapitalize="none" spellCheck={false} required pattern={".*\\S.*"} maxLength={40} />
      <label htmlFor="trip-login-password">Password{setup && <span className="setup-hint">At least 8 characters</span>}</label>
      <PasswordInput id="trip-login-password" value={password} onChange={setPassword} newPassword={!!setup} />
      {setup && <><label htmlFor="confirm-password">Confirm password</label>
        <PasswordInput id="confirm-password" value={setup.confirmation} onChange={setup.setConfirmation} newPassword label="password confirmation" /></>}
      {error && <p role="alert" className="login-error">{error}</p>}
      <button type="submit" className="login-send" disabled={busy}>{setup ? (busy ? "Creating account…" : "Create administrator account") : (busy ? "Signing in…" : "Sign in")}
        <span aria-hidden="true">→</span></button>
    </form>
    {!setup && registration && <div className="login-invite"><LineIcon name="accounts" size={18} color="currentColor" />
      {registration.full ? <span>Registration is full.</span> : registration.mode === "open" ?
      <span>New here? <a href="/register">Create an account</a></span> :
      <span>New here? Ask the host for an invitation link.</span>}</div>}
  </AuthPostcard>;
}

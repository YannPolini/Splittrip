import { AuthPostcard, PasswordInput } from "./login-postcard";
import { useRegistration, type RegistrationProps } from "./use-registration";

export function RegisterScreen(props: RegistrationProps) {
  const form = useRegistration(props);
  return <AuthPostcard countryside title={form.title} description={form.description}>
    {form.createdAs ? <a className="login-send signup-signin" href="/login">Sign in<span aria-hidden="true">→</span></a> : <>
      {!props.unavailable && <form onSubmit={event => { event.preventDefault(); void form.submit(); }} aria-busy={props.checking || form.busy}>
        <label htmlFor="signup-person">Display name</label>
        <input id="signup-person" name="name" autoComplete="name" required maxLength={60}
          value={form.person} onChange={event => form.setPerson(event.target.value)} />
        <label htmlFor="signup-username">Username</label>
        <input id="signup-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={40}
          value={form.username} onChange={event => form.setUsername(event.target.value)} />
        <label htmlFor="signup-password">Password<span className="setup-hint">At least 8 characters</span></label>
        <PasswordInput id="signup-password" value={form.password} onChange={form.setPassword} newPassword />
        <label htmlFor="signup-confirm">Confirm password</label>
        <PasswordInput id="signup-confirm" value={form.confirmation} onChange={form.setConfirmation} newPassword label="password confirmation" />
        {form.error && <p role="alert" className="login-error">{form.error}</p>}
        <button className="login-send" type="submit" disabled={props.checking || form.busy}>{form.busy ? "Creating account…" : "Create account"}
          <span aria-hidden="true">→</span></button>
      </form>}
      <div className="login-invite"><span>Already have an account? <a href="/login">Sign in</a></span></div>
    </>}
  </AuthPostcard>;
}

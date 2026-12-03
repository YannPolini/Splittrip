import { AuthPostcard } from "./login-postcard";
import { useRegistration, type RegistrationProps } from "./use-registration";
import { Action, Field, Label } from "./ui";

export function RegisterScreen(props: RegistrationProps) {
  const form = useRegistration(props);
  return <AuthPostcard countryside title={form.title} description={form.description}>
    {!form.createdAs && !props.unavailable && <>
      <Field label="Display name" value={form.person} onChangeText={form.setPerson} maxLength={60} autoComplete="name" />
      <Field label="Username" value={form.username} onChangeText={form.setUsername} autoCapitalize="none" autoCorrect={false} maxLength={40} autoComplete="username" />
      <Field label="Password · At least 8 characters" secret value={form.password} onChangeText={form.setPassword} autoComplete="new-password" maxLength={128} />
      <Field label="Confirm password" secret value={form.confirmation} onChangeText={form.setConfirmation} autoComplete="new-password" maxLength={128} />
      {form.error ? <Label alert>{form.error}</Label> : null}
      <Action disabled={props.checking || form.busy || !form.person.trim() || !form.username.trim() || form.password.length < 8 || !form.confirmation} onPress={form.submit}>
        {form.busy ? "Creating account…" : "Create account"}</Action>
    </>}
    {!form.createdAs && <Label muted>Already have an account?</Label>}
    <Action quiet={!form.createdAs} onPress={props.onSignIn}>Sign in</Action>
  </AuthPostcard>;
}

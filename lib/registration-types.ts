export type RegistrationMode = "invite-only" | "open";

export type RegistrationSettings = {
  mode: RegistrationMode;
  accountLimit: number | null;
  activeAccounts: number;
};

export type Invitation = {
  id: number;
  label: string;
  maxUses: number;
  used: number;
  expiresAt: number;
  revoked: number;
};

export type RegistrationAdminState = RegistrationSettings & { invitations: Invitation[] };

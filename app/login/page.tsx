import { WebAuth } from "@/client/web-auth";
import { publicRegistrationState } from "@/lib/server/public-registration";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <WebAuth initialRegistration={publicRegistrationState()} />;
}

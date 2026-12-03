"use client";

import { AuthPostcard } from "@/client/login-postcard";

export default function NotFound() {
  return <AuthPostcard title="Page not found." description="This link doesn’t lead to a Splittrip page.">
    <a className="login-send" href="/trips">Back to trips</a>
  </AuthPostcard>;
}

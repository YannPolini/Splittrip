"use client";

import { AuthPostcard } from "@/client/login-postcard";

export default function NotFound() {
  return <AuthPostcard title="Page not found">
    <a className="login-send" href="/trips">Back to trips</a>
  </AuthPostcard>;
}

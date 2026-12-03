import { Platform } from "react-native";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export async function api<T>(path: string, method = "GET", data?: object): Promise<T> {
  const origin = Platform.OS === "web" ? "" : process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
  if (origin === undefined) throw new Error("Set EXPO_PUBLIC_API_URL to the address of your Splittrip server.");
  const response = await fetch(origin + path, {
    method,
    credentials: "include",
    headers: data ? { "Content-Type": "application/json" } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new ApiError(result.error || "The request failed.", response.status, result.code);
  return result as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Could not reach Splittrip.";

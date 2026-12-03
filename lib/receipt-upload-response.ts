/** The server or an upstream proxy can reject an upload before the JSON API runs. */
export async function readReceiptUploadResponse(response: Response) {
  const result: unknown = await response.json().catch(() => null);
  if (result && typeof result === "object" && !Array.isArray(result)) return result;

  switch (response.status) {
    case 413:
      throw new Error("The server rejected this photo because of its size. Try a smaller copy.");
    case 401:
      throw new Error("Your session has ended. Sign in again, then upload the photo.");
    case 408:
    case 504:
      throw new Error("The upload timed out. Check your receipt list before trying again.");
    default:
      throw new Error("Splittrip couldn't confirm the upload. Check your receipt list before trying again.");
  }
}

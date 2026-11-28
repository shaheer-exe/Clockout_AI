// Addresses this server is reachable on, so the UI can show a QR code for opening /phone on a real phone.
import os from "node:os";

export async function GET(req: Request) {
  const host = req.headers.get("host") ?? "localhost:3000";
  const port = host.split(":")[1] ?? "3000";
  const lanUrls: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family === "IPv4" && !ni.internal && !ni.address.startsWith("169.254.")) lanUrls.push(`http://${ni.address}:${port}`);
    }
  }
  return Response.json({ host, lanUrls });
}

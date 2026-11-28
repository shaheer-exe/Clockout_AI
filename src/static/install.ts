// Imported for its side effect by the live-data module: in the browser-only build it installs the in-page backend
// before anything opens a connection. In the normal (server) build this does nothing.
import { STATIC_DEMO } from "@/lib/static-demo";
import { installStaticBackend } from "./backend";

if (STATIC_DEMO && typeof window !== "undefined") installStaticBackend();

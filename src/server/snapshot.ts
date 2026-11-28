import { runtime } from "./runtime";
import { fullSnapshot as full, phoneSnapshot as phone } from "@/runtime/snapshot";

export const fullSnapshot = () => full(runtime());
export const phoneSnapshot = () => phone(runtime());

import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth";

// All Better Auth endpoints: /api/auth/sign-up/email, /sign-in/email, /sign-out, /callback/google, ...
export const { GET, POST } = toNextJsHandler(auth);

import { z } from "zod";

// Shared by the sign-up/sign-in forms (instant feedback) and the server (the check that counts).

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));

export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100, "Name is too long"),
  email,
  // Upper bound stops someone posting megabytes into the password hasher.
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters"),
});

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;

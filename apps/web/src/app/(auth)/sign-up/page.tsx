import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@billbuddy/ui/components/card";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GoogleButton } from "@/components/auth/google-button";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { googleEnabled } from "@/server/env";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Create account · BillBuddy" };

export default async function SignUpPage() {
  if (await getSession()) redirect("/app");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>We&apos;ll set up a workspace for your bills.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {googleEnabled ? <GoogleButton next="/app" /> : null}
        <SignUpForm />
      </CardContent>
      <CardFooter className="text-sm text-muted-foreground">
        Already have an account?&nbsp;
        <Link href="/sign-in" className="text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </CardFooter>
    </Card>
  );
}

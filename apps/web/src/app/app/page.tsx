import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@billbuddy/ui/components/card";
import type { Metadata } from "next";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "BillBuddy" };

// Placeholder app home. The bills list (F6) replaces this.
export default async function AppHomePage() {
  const ctx = await requireWorkspace();

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-16">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{ctx.workspaceName}</h1>
        <SignOutButton />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>You&apos;re signed in</CardTitle>
          <CardDescription>Bill upload arrives with the next feature.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-1 text-sm">
          <p>
            <span className="text-muted-foreground">Name:</span> {ctx.userName}
          </p>
          <p>
            <span className="text-muted-foreground">Email:</span> {ctx.userEmail}
          </p>
          <p>
            <span className="text-muted-foreground">Role:</span> {ctx.role}
          </p>
        </CardContent>
      </Card>
    </main>
  );
}

import { SignInButton } from "@/components/SignInButton";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function SignInPage() {
  const session = await auth();
  if (session) redirect("/calendar");

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6">
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Book Commander</h1>
          <p className="text-sm text-muted-foreground">Sign in to manage your bookings.</p>
        </div>
        <SignInButton />
      </div>
    </main>
  );
}

"use client";

import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";

export function SignInButton() {
  return (
    <Button
      onClick={() => signIn("google", { callbackUrl: "/calendar" })}
      className="w-full"
      size="lg"
    >
      Continue with Google
    </Button>
  );
}

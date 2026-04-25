import { signIn } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export function SignInButton() {
  return (
    <form
      action={async () => {
        "use server";
        await signIn("google", { redirectTo: "/calendar" });
      }}
    >
      <Button type="submit" className="w-full" size="lg">
        Continue with Google
      </Button>
    </form>
  );
}

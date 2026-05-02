import { signIn } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { getTranslations } from "next-intl/server";

export async function SignInButton() {
  const t = await getTranslations("auth");
  return (
    <form
      action={async () => {
        "use server";
        await signIn("google", { redirectTo: "/calendar" });
      }}
    >
      <Button type="submit" className="w-full" size="lg">
        {t("continueWithGoogle")}
      </Button>
    </form>
  );
}

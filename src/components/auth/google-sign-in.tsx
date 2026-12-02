"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { routes } from "@/lib/routes";
import { showError } from "@/lib/toast";
import { GoogleIcon } from "@/components/icons/google-icon";
import { Button } from "@/components/ui/button";

/**
 * "Continue with Google", above the email form, with an "or" under it.
 * Goes to Google and back: to home, or to onboarding for a new account.
 */
export function GoogleSignIn() {
  const [isRedirecting, setIsRedirecting] = useState(false);

  const signIn = async () => {
    setIsRedirecting(true);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: routes.home,
      newUserCallbackURL: routes.onboarding,
    });
    // On success the page has already left for Google.
    if (error) {
      showError(error.message ?? "Couldn't sign in with Google");
      setIsRedirecting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-6">
      <Button
        type="button"
        variant="ghost"
        isLoading={isRedirecting}
        onClick={signIn}
        className="w-full bg-white/8 text-white hover:bg-white/12 hover:text-white"
      >
        <GoogleIcon className="size-4" />
        <span className="text-body-sm font-medium">Continue with Google</span>
      </Button>
      <div className="flex items-center gap-3 text-caption-base text-background/50">
        <span className="h-px flex-1 bg-white/10" />
        or
        <span className="h-px flex-1 bg-white/10" />
      </div>
    </div>
  );
}

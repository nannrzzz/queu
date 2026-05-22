import { SignIn, SignUp } from '@clerk/clerk-react';

interface AuthGateProps {
  mode?: 'sign-in' | 'sign-up';
}

export function AuthGate({ mode = 'sign-in' }: AuthGateProps) {
  // If there's a workspace invite token in the URL, surface it as context
  // so the user knows why they're being asked to sign in.
  // The token stays in the URL through Clerk's sign-in flow and is picked up
  // by AuthenticatedApp after sign-in completes.
  const params = new URLSearchParams(window.location.search);
  const hasInvite = params.has('workspace_invite_token');

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="mb-8 text-center">
        <div className="w-14 h-14 bg-gradient-to-r from-primary to-secondary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
          <span className="text-white font-bold text-2xl">Q</span>
        </div>
        {hasInvite ? (
          <>
            <h1 className="text-3xl font-bold text-foreground">You're invited to Queu</h1>
            <p className="text-muted-foreground mt-2">Sign in or create an account to accept your invite.</p>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-bold text-foreground">Welcome to Queu</h1>
            <p className="text-muted-foreground mt-2">Your meeting prep, sorted.</p>
          </>
        )}
      </div>
      {mode === 'sign-up' ? <SignUp routing="hash" /> : <SignIn routing="hash" />}
    </div>
  );
}

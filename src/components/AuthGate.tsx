import { SignIn } from '@clerk/clerk-react';

export function AuthGate() {
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="mb-8 text-center">
        <div className="w-14 h-14 bg-gradient-to-r from-primary to-secondary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
          <span className="text-white font-bold text-2xl">Q</span>
        </div>
        <h1 className="text-3xl font-bold text-foreground">Welcome to Queu</h1>
        <p className="text-muted-foreground mt-2">Your meeting prep, sorted.</p>
      </div>
      <SignIn routing="hash" />
    </div>
  );
}

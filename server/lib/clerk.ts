import { createClerkClient } from '@clerk/backend';

interface ClerkUserSummary {
  id: string;
  firstName?: string;
  lastName?: string;
}

export async function findClerkUserByEmail(email: string): Promise<ClerkUserSummary | null> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return null;

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return null;

  try {
    const clerk = createClerkClient({ secretKey });
    const users = await clerk.users.getUserList({ emailAddress: [normalizedEmail] });
    const user = users.data[0];
    if (!user) return null;

    return {
      id: user.id,
      firstName: user.firstName ?? undefined,
      lastName: user.lastName ?? undefined,
    };
  } catch {
    return null;
  }
}

export async function deleteClerkUser(userId: string): Promise<void> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new Error('CLERK_SECRET_KEY missing');
  const clerk = createClerkClient({ secretKey });
  await clerk.users.deleteUser(userId);
}

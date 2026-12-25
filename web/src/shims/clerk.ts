import * as Clerk from "@clerk/react";

export const HAS_CLERK_KEY = Boolean(import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

const noop = () => {};
const devClerk = {
  loaded: true,
  signOut: async () => {},
  openUserProfile: noop,
  openSignIn: noop,
  openSignUp: noop,
  closeUserProfile: noop,
  setActive: async () => {},
  session: null,
  user: null,
};

const devAuth = () => ({
  isLoaded: true,
  isSignedIn: false,
  userId: null as string | null,
  sessionId: null as string | null,
  getToken: async () => null as string | null,
  signOut: async () => {},
});

const devUserState = () => ({ isLoaded: true, isSignedIn: false, user: null });

export const useClerk: typeof Clerk.useClerk = HAS_CLERK_KEY
  ? Clerk.useClerk
  : (() => devClerk as unknown as ReturnType<typeof Clerk.useClerk>);

export const useAuth: typeof Clerk.useAuth = HAS_CLERK_KEY
  ? Clerk.useAuth
  : (() => devAuth() as unknown as ReturnType<typeof Clerk.useAuth>);

export const useUser: typeof Clerk.useUser = HAS_CLERK_KEY
  ? Clerk.useUser
  : (() => devUserState() as unknown as ReturnType<typeof Clerk.useUser>);

export { SignIn, SignUp, ClerkProvider } from "@clerk/react";

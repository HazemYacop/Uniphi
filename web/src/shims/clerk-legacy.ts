import * as Clerk from "@clerk/react/legacy";
import { HAS_CLERK_KEY } from "./clerk";

const devSignIn = () => ({
  isLoaded: false,
  signIn: undefined,
  setActive: async (_params: unknown) => {},
});

const devSignUp = () => ({
  isLoaded: false,
  signUp: undefined,
  setActive: async (_params: unknown) => {},
});

export const useSignIn: typeof Clerk.useSignIn = HAS_CLERK_KEY
  ? Clerk.useSignIn
  : (devSignIn as unknown as typeof Clerk.useSignIn);

export const useSignUp: typeof Clerk.useSignUp = HAS_CLERK_KEY
  ? Clerk.useSignUp
  : (devSignUp as unknown as typeof Clerk.useSignUp);

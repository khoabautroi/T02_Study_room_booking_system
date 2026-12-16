import { AuthService } from "./authService";
import { FixtureAuthRepository } from "./fixtureAuth";

declare const process: { env: {
  EXPO_PUBLIC_AUTH_FIXTURE?: string;
  EXPO_PUBLIC_MY_BOOKINGS_FIXTURE?: string;
} };
const authMode = process.env.EXPO_PUBLIC_AUTH_FIXTURE;
const bookingsMode = process.env.EXPO_PUBLIC_MY_BOOKINGS_FIXTURE;
const scenario = bookingsMode === "data" || bookingsMode === "empty" || bookingsMode === "error" || bookingsMode === "cancel-error"
  ? bookingsMode : undefined;
export const authPreview = __DEV__ && (
  authMode === "data" || authMode === "send-error" || (!authMode && !!scenario)
);
export const listMode = __DEV__ ? scenario ?? (authPreview ? "data" : undefined) : undefined;
export const auth = new AuthService(authPreview ? new FixtureAuthRepository(authMode === "send-error") : null);

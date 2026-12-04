import { ApiError } from "../errors.js";

export const roles = ["USER", "MODERATOR", "ADMIN"] as const;
export type Role = (typeof roles)[number];
export function requireRole(role: Role, allowed: readonly Role[]): void {
  if (!allowed.includes(role))
    throw new ApiError(403, "FORBIDDEN", "Permission denied");
}
export function requireActive(status: string): void {
  if (status !== "ACTIVE")
    throw new ApiError(403, "ACCOUNT_DISABLED", "Account is not available");
}

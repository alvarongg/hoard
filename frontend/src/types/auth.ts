export type UserRole = "admin" | "user" | "viewer";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string | null;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface UserCreate {
  username: string;
  displayName?: string;
  password: string;
  role: UserRole;
  mustChangePassword?: boolean;
}

export interface UserUpdate {
  displayName?: string | null;
  role?: UserRole;
  isActive?: boolean;
  password?: string;
  mustChangePassword?: boolean;
}

export type TokenScope = "extension" | "api";

export interface ApiTokenInfo {
  id: string;
  name: string;
  tokenPrefix: string;
  scope: TokenScope;
  revoked: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ApiTokenCreated extends ApiTokenInfo {
  /** Shown once; never retrievable again. */
  token: string;
}

import { fetchApi, toSnakeCase } from "./api";
import type {
  ApiTokenCreated,
  ApiTokenInfo,
  AuthUser,
  TokenScope,
  UserCreate,
  UserUpdate,
} from "../types/auth";

export const authApi = {
  login: (username: string, password: string): Promise<AuthUser> =>
    fetchApi<AuthUser>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  logout: (): Promise<void> => fetchApi<void>("/auth/logout", { method: "POST" }),

  me: (): Promise<AuthUser> => fetchApi<AuthUser>("/auth/me"),

  changePassword: (currentPassword: string, newPassword: string): Promise<void> =>
    fetchApi<void>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    }),

  listTokens: (): Promise<ApiTokenInfo[]> => fetchApi<ApiTokenInfo[]>("/auth/tokens"),

  createToken: (name: string, scope: TokenScope): Promise<ApiTokenCreated> =>
    fetchApi<ApiTokenCreated>("/auth/tokens", {
      method: "POST",
      body: JSON.stringify({ name, scope }),
    }),

  revokeToken: (id: string): Promise<void> =>
    fetchApi<void>(`/auth/tokens/${id}`, { method: "DELETE" }),

  listUsers: (): Promise<AuthUser[]> => fetchApi<AuthUser[]>("/users"),

  createUser: (data: UserCreate): Promise<AuthUser> =>
    fetchApi<AuthUser>("/users", {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  updateUser: (id: string, data: UserUpdate): Promise<AuthUser> =>
    fetchApi<AuthUser>(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  deleteUser: (id: string): Promise<void> =>
    fetchApi<void>(`/users/${id}`, { method: "DELETE" }),
};

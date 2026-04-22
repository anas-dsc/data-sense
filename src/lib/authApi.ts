import { apiClient } from "./apiClient";

/** Public user payload from Flask (matches /register and /login `data.user`). */
export type UserPublic = {
  id: number;
  name: string;
  email: string;
  created_at: string | null;
};

type RegisterData = { user: UserPublic };
type LoginData = { user: UserPublic };

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<UserPublic> {
  const res = await apiClient.post<RegisterData>("/register", input);
  return res.data.user;
}

export async function loginAccount(input: {
  email: string;
  password: string;
}): Promise<UserPublic> {
  const res = await apiClient.post<LoginData>("/login", input);
  return res.data.user;
}

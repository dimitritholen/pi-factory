import { UserError } from "./errors.js";

export function requireRole(data, user, role) {
  if (!data.users[user]?.roles.includes(role)) throw new UserError(`${user} needs the role ${role}`);
}

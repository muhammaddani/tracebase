import { WorkspaceRole } from "@prisma/client";

const roleRank: Record<WorkspaceRole, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

export function hasMinimumRole(role: WorkspaceRole, required: WorkspaceRole) {
  return roleRank[role] >= roleRank[required];
}

export const canUploadDocuments = (role: WorkspaceRole) => hasMinimumRole(role, "MEMBER");

export const canDeleteDocument = (role: WorkspaceRole, isUploader: boolean) =>
  hasMinimumRole(role, "ADMIN") || (hasMinimumRole(role, "MEMBER") && isUploader);

export const canManageWorkspace = (role: WorkspaceRole) => hasMinimumRole(role, "ADMIN");

export const canRenameWorkspace = (role: WorkspaceRole) => hasMinimumRole(role, "ADMIN");

export const canDeleteWorkspace = (role: WorkspaceRole) => role === "OWNER";

export const canLeaveWorkspace = (role: WorkspaceRole) => role !== "OWNER";

export const canViewAuditLogs = (role: WorkspaceRole) => hasMinimumRole(role, "ADMIN");

export function canAssignRole(actorRole: WorkspaceRole, targetRole: WorkspaceRole) {
  if (targetRole === "OWNER") return false;
  if (actorRole === "OWNER") return true;
  if (actorRole === "ADMIN") return targetRole === "MEMBER" || targetRole === "VIEWER";
  return false;
}

export function canModifyMember(actorRole: WorkspaceRole, existingRole: WorkspaceRole) {
  if (existingRole === "OWNER") return false;
  if (actorRole === "OWNER") return true;
  if (actorRole === "ADMIN") return existingRole === "MEMBER" || existingRole === "VIEWER";
  return false;
}

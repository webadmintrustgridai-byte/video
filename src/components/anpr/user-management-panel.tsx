// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// User Management & Role-Based Access Control Panel (RBAC)
// ============================================================================

import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import React, { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/anpr/auth-context";
import {
  type AppRole,
  type AppUser,
  ROLE_DEFINITIONS,
} from "@/lib/anpr/auth-types";

export function UserManagementPanel() {
  const {
    currentUser,
    users,
    activeRole,
    hasPermission,
    switchRole,
    addUser,
    updateUser,
    toggleUserActive,
    requestPasswordReset,
  } = useAuth();

  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Form states for Add / Edit
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    role: "security_operator" as AppRole,
    badgeNumber: "",
    department: "Security Operations",
  });

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.badgeNumber.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q)
      );
    });
  }, [users, searchTerm, roleFilter]);

  const canManageUsers = hasPermission("users:manage");

  const handleOpenAddUser = () => {
    setFormData({
      fullName: "",
      email: "",
      role: "security_operator",
      badgeNumber: `SEC-${Math.floor(1000 + Math.random() * 9000)}`,
      department: "Main Gate Operations",
    });
    setIsAddUserOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName.trim() || !formData.email.trim()) {
      setFeedbackMessage({ type: "error", text: "Name and email are required." });
      return;
    }
    const res = await addUser(formData);
    if (res.success) {
      setIsAddUserOpen(false);
      setFeedbackMessage({
        type: "success",
        text: `User account created for ${formData.fullName} (${formData.role}).`,
      });
    } else {
      setFeedbackMessage({ type: "error", text: res.error || "Failed to create user." });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const res = await updateUser(editingUser.id, {
      fullName: editingUser.fullName,
      role: editingUser.role,
      department: editingUser.department,
      badgeNumber: editingUser.badgeNumber,
    });
    if (res.success) {
      setEditingUser(null);
      setFeedbackMessage({
        type: "success",
        text: `Updated profile for ${editingUser.fullName}.`,
      });
    } else {
      setFeedbackMessage({ type: "error", text: res.error || "Failed to update user." });
    }
  };

  const handleToggleActive = async (user: AppUser) => {
    const res = await toggleUserActive(user.id);
    if (res.success) {
      setFeedbackMessage({
        type: "success",
        text: `User ${user.fullName} is now ${user.isActive ? "deactivated" : "active"}.`,
      });
    } else {
      setFeedbackMessage({ type: "error", text: res.error || "Could not update status." });
    }
  };

  const handleResetPassword = async (user: AppUser) => {
    const res = await requestPasswordReset(user.email);
    setFeedbackMessage({
      type: res.success ? "success" : "error",
      text: res.message,
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Quick Role Simulator */}
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-border/80 bg-card p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              User Management & Role-Based Access Control
            </h1>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Enterprise RBAC · Enforced across UI navigation, sensitive actions, and Supabase Row Level Security
          </p>
        </div>

        {/* Live Role Switcher for Development / Security Testing */}
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/80 bg-background/80 p-2 text-xs">
          <span className="text-[11px] font-medium text-muted-foreground">Simulate Role:</span>
          {(["admin", "security_supervisor", "security_operator"] as AppRole[]).map((role) => {
            const isCurrent = activeRole === role;
            const def = ROLE_DEFINITIONS[role];
            return (
              <button
                key={role}
                type="button"
                onClick={() => switchRole(role)}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                  isCurrent
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
                title={`Switch active test role to ${def.title}`}
              >
                {role === "admin"
                  ? "Admin"
                  : role === "security_supervisor"
                    ? "Supervisor"
                    : "Operator"}
              </button>
            );
          })}
        </div>
      </div>

      {feedbackMessage && (
        <div
          className={`flex items-center justify-between rounded-md border px-4 py-3 text-xs ${
            feedbackMessage.type === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackMessage.type === "success" ? (
              <CheckCircle2 className="size-4 shrink-0" />
            ) : (
              <AlertTriangle className="size-4 shrink-0" />
            )}
            <span>{feedbackMessage.text}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setFeedbackMessage(null)}
            className="h-6 text-[11px]"
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Role Definitions & Capability Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {(["admin", "security_supervisor", "security_operator"] as AppRole[]).map((roleKey) => {
          const def = ROLE_DEFINITIONS[roleKey];
          const isUserRole = currentUser?.role === roleKey;
          return (
            <div
              key={roleKey}
              className={`rounded-lg border p-4 transition-all ${
                isUserRole
                  ? "border-primary/60 bg-primary/5 shadow-sm"
                  : "border-border/70 bg-card"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <Badge className={def.badgeColor}>{def.title}</Badge>
                {isUserRole && (
                  <span className="flex items-center gap-1 font-mono text-[10px] text-primary">
                    <UserCheck className="size-3" /> Active User
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {def.description}
              </p>
              <div className="mt-3 border-t border-border/50 pt-2 text-[11px]">
                <span className="text-muted-foreground">Permissions: </span>
                <span className="font-mono text-foreground">
                  {def.permissions.length} capabilities
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter and Action Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by name, email, badge..."
              className="h-9 pl-8 text-xs"
            />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="h-9 w-40 text-xs">
              <SelectValue placeholder="All Roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Roles</SelectItem>
              <SelectItem value="admin">Administrators</SelectItem>
              <SelectItem value="security_supervisor">Supervisors</SelectItem>
              <SelectItem value="security_operator">Operators</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {canManageUsers ? (
          <Button
            type="button"
            onClick={handleOpenAddUser}
            className="gap-1.5 text-xs font-semibold"
          >
            <UserPlus className="size-4" />
            Add User
          </Button>
        ) : (
          <div className="text-[11px] text-muted-foreground">
            🔒 User modifications restricted to System Administrators.
          </div>
        )}
      </div>

      {/* Users Table */}
      <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/80 bg-secondary/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Badge & Department</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Last Active</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredUsers.length > 0 ? (
                filteredUsers.map((u) => {
                  const roleDef = ROLE_DEFINITIONS[u.role];
                  const isCurrent = currentUser?.id === u.id;
                  return (
                    <tr
                      key={u.id}
                      className={`hover:bg-secondary/20 transition-colors ${
                        !u.isActive ? "opacity-60 bg-destructive/5" : ""
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-foreground flex items-center gap-1.5">
                          {u.fullName}
                          {isCurrent && (
                            <span className="rounded-sm bg-primary/20 text-primary px-1 text-[9px]">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="text-muted-foreground text-[11px]">{u.email}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge className={roleDef?.badgeColor || ""}>
                          {roleDef?.title || u.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-mono text-foreground">{u.badgeNumber}</div>
                        <div className="text-muted-foreground text-[11px]">{u.department}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[10px] font-semibold ${
                            u.isActive
                              ? "bg-emerald-500/10 text-emerald-400"
                              : "bg-destructive/15 text-destructive"
                          }`}
                        >
                          <span
                            className={`size-1.5 rounded-full ${
                              u.isActive ? "bg-emerald-400" : "bg-destructive"
                            }`}
                          />
                          {u.isActive ? "Active" : "Deactivated"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-muted-foreground text-[11px]">
                        {u.lastLoginAt
                          ? new Date(u.lastLoginAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })
                          : "Never"}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {canManageUsers && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingUser(u)}
                                className="h-7 text-[11px]"
                              >
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleToggleActive(u)}
                                disabled={isCurrent}
                                className={`h-7 text-[11px] ${
                                  u.isActive ? "text-destructive" : "text-emerald-400"
                                }`}
                                title={
                                  isCurrent
                                    ? "Cannot deactivate your own user account"
                                    : u.isActive
                                      ? "Deactivate user"
                                      : "Activate user"
                                }
                              >
                                {u.isActive ? "Deactivate" : "Activate"}
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleResetPassword(u)}
                            className="h-7 text-[11px] text-muted-foreground hover:text-foreground"
                            title="Trigger password reset email / token"
                          >
                            <KeyRound className="size-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No users match search criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Dialog */}
      <Dialog open={isAddUserOpen} onOpenChange={setIsAddUserOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleCreateUser}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserPlus className="size-4 text-primary" />
                Provision User Account
              </DialogTitle>
              <DialogDescription className="text-xs">
                Create a verified security credentials profile with assigned RBAC permissions.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3.5 py-4 text-xs">
              <div>
                <Label htmlFor="newUserFullName">Full Name</Label>
                <Input
                  id="newUserFullName"
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  placeholder="Officer Jane Doe"
                  className="mt-1 h-8 text-xs"
                  required
                />
              </div>

              <div>
                <Label htmlFor="newUserEmail">Email Address</Label>
                <Input
                  id="newUserEmail"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="jane.doe@gatewatch.internal"
                  className="mt-1 h-8 text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="newUserRole">Access Role</Label>
                  <Select
                    value={formData.role}
                    onValueChange={(val: AppRole) => setFormData({ ...formData, role: val })}
                  >
                    <SelectTrigger id="newUserRole" className="mt-1 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="security_operator">Security Operator</SelectItem>
                      <SelectItem value="security_supervisor">Security Supervisor</SelectItem>
                      <SelectItem value="admin">System Administrator</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="newUserBadge">Badge Number</Label>
                  <Input
                    id="newUserBadge"
                    value={formData.badgeNumber}
                    onChange={(e) => setFormData({ ...formData, badgeNumber: e.target.value })}
                    className="mt-1 h-8 font-mono text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="newUserDept">Department</Label>
                <Input
                  id="newUserDept"
                  value={formData.department}
                  onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                  className="mt-1 h-8 text-xs"
                  required
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsAddUserOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" className="font-semibold">
                Provision User
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      {editingUser && (
        <Dialog open={Boolean(editingUser)} onOpenChange={(open) => !open && setEditingUser(null)}>
          <DialogContent className="sm:max-w-md">
            <form onSubmit={handleSaveEdit}>
              <DialogHeader>
                <DialogTitle>Edit User: {editingUser.fullName}</DialogTitle>
                <DialogDescription className="text-xs">
                  Modify role assignment, badge number or department.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3.5 py-4 text-xs">
                <div>
                  <Label htmlFor="editFullName">Full Name</Label>
                  <Input
                    id="editFullName"
                    value={editingUser.fullName}
                    onChange={(e) => setEditingUser({ ...editingUser, fullName: e.target.value })}
                    className="mt-1 h-8 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="editRole">Assigned Role</Label>
                    <Select
                      value={editingUser.role}
                      onValueChange={(val: AppRole) =>
                        setEditingUser({ ...editingUser, role: val })
                      }
                    >
                      <SelectTrigger id="editRole" className="mt-1 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="security_operator">Security Operator</SelectItem>
                        <SelectItem value="security_supervisor">Security Supervisor</SelectItem>
                        <SelectItem value="admin">System Administrator</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="editBadge">Badge Number</Label>
                    <Input
                      id="editBadge"
                      value={editingUser.badgeNumber}
                      onChange={(e) =>
                        setEditingUser({ ...editingUser, badgeNumber: e.target.value })
                      }
                      className="mt-1 h-8 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="editDept">Department</Label>
                  <Input
                    id="editDept"
                    value={editingUser.department}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, department: e.target.value })
                    }
                    className="mt-1 h-8 text-xs"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingUser(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="font-semibold">
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

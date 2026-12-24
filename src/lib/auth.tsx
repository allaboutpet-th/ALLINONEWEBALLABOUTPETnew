import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { REMEMBER_KEY } from './supabase';
import { rememberAccount, signOutAndForget } from './accounts';
import type {
  AccessLevel,
  Branch,
  ModuleDef,
  ModuleKey,
  Profile,
  Role,
  RoleKey,
} from './types';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  roles: Role[];
  allRoles: Role[];
  modules: ModuleDef[];
  branches: Branch[];
  activeBranch: Branch | null;
  setActiveBranchId: (id: string | null) => void;
  access: Record<ModuleKey, AccessLevel>;
  hasRole: (keys: RoleKey[]) => boolean;
  userBranchIds: string[] | null;
  loading: boolean;
  accessReady: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const ALL_MODULE_KEYS: ModuleKey[] = [
  'dashboard', 'my_day', 'attendance', 'salary', 'sales',
  'stock', 'purchasing', 'online', 'marketing', 'customer_service',
  'order_center', 'store_evaluation', 'user_management', 'branch_management',
  'data_tables', 'calculator', 'system_settings',
];

const STORAGE_KEY_BRANCH = 'aap:active_branch';

/** Everyone approved can open everything, except the money / admin pages (salary, users, system settings). */
const ADMIN_ONLY: ModuleKey[] = ['salary', 'user_management', 'system_settings'];
function computeAccess(isActive: boolean, isAdmin: boolean, isTop = false): Record<ModuleKey, AccessLevel> {
  const result = {} as Record<ModuleKey, AccessLevel>;
  for (const key of ALL_MODULE_KEYS) result[key] = !isActive ? 'none' : ADMIN_ONLY.includes(key) && !isAdmin ? 'none' : 'full';
  // Pay data: only owner / super admin see everybody's; everyone else ("view") opens just their own pay, advances and loans.
  if (isActive) result.salary = isTop ? 'full' : 'view';
  return result;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [allRoles, setAllRoles] = useState<Role[]>([]);
  const [modules, setModules] = useState<ModuleDef[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchIdState] = useState<string | null>(null);
  const [userBranchIds, setUserBranchIds] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessReady, setAccessReady] = useState(false);

  const loadProfileAndMeta = useCallback(async (userId: string) => {
    const [profileRes, rolesRes, userRolesRes, modulesRes, branchesRes, userBranchesRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('roles').select('*').order('sort_order'),
      supabase.from('user_roles').select('role_id').eq('user_id', userId),
      supabase.from('modules').select('*').order('sort_order'),
      supabase.from('branches').select('*').order('name'),
      supabase.from('user_branches').select('branch_id').eq('user_id', userId),
    ]);

    if (profileRes.data) setProfile(profileRes.data as Profile);
    if (modulesRes.data) setModules(modulesRes.data as ModuleDef[]);

    const allRolesData = (rolesRes.data as Role[] | null) ?? [];
    setAllRoles(allRolesData);
    const userRoleIds = (userRolesRes.data ?? []).map((ur: { role_id: string }) => ur.role_id);
    const ownedRoles = allRolesData.filter((r) => userRoleIds.includes(r.id));
    setRoles(ownedRoles);

    // Determine accessible branches: owner/super_admin see all; others see only their assigned branches
    const isPrivileged = ownedRoles.some((r) => r.key === 'owner' || r.key === 'super_admin');
    const assignedBranchIds = (userBranchesRes.data ?? []).map((ub: { branch_id: string }) => ub.branch_id);

    if (isPrivileged) {
      setBranches(branchesRes.data as Branch[]);
      setUserBranchIds(null);
    } else {
      const allBranches = branchesRes.data as Branch[] ?? [];
      if (assignedBranchIds.length > 0) {
        setBranches(allBranches.filter((b) => assignedBranchIds.includes(b.id)));
      } else {
        setBranches(allBranches);
      }
      setUserBranchIds(assignedBranchIds);
    }

    setAccessReady(true);
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        loadProfileAndMeta(data.session.user.id).finally(() => mounted && setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      (async () => {
        setSession(newSession);
        rememberAccount(newSession); // keep its newest login for quick switching
        if (newSession?.user) {
          await loadProfileAndMeta(newSession.user.id);
        } else {
          setProfile(null);
          setRoles([]);
          setAllRoles([]);
          setModules([]);
          setBranches([]);
          setUserBranchIds(null);
        }
        setLoading(false);
      })();
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfileAndMeta]);

  useEffect(() => {
    if (branches.length === 0) return;
    if (profile?.default_branch_id && branches.some((b) => b.id === profile.default_branch_id)) {
      setActiveBranchIdState(profile.default_branch_id);
      return;
    }
    const stored = localStorage.getItem(STORAGE_KEY_BRANCH);
    if (stored && branches.some((b) => b.id === stored)) {
      setActiveBranchIdState(stored);
      return;
    }
    const firstActive = branches.find((b) => b.is_active);
    setActiveBranchIdState(firstActive?.id ?? null);
  }, [branches, profile?.default_branch_id]);

  const setActiveBranchId = useCallback((id: string | null) => {
    setActiveBranchIdState(id);
    if (id) localStorage.setItem(STORAGE_KEY_BRANCH, id);
    else localStorage.removeItem(STORAGE_KEY_BRANCH);
  }, []);

  const access = useMemo<Record<ModuleKey, AccessLevel>>(
    () => computeAccess(profile?.status === 'active', roles.some((r) => r.key === 'owner' || r.key === 'super_admin' || r.key === 'admin'), roles.some((r) => r.key === 'owner' || r.key === 'super_admin')),
    [roles, profile?.status],
  );

  const hasRole = useCallback(
    (keys: RoleKey[]) => roles.some((r) => keys.includes(r.key)),
    [roles],
  );

  const signOut = useCallback(async () => {
    await signOutAndForget(); // this account leaves the quick-switch list on this device
    setActiveBranchIdState(null);
    localStorage.removeItem(STORAGE_KEY_BRANCH);
    localStorage.removeItem(REMEMBER_KEY);
  }, []);

  // Name and photo for the quick-switch list.
  useEffect(() => { if (session && profile) rememberAccount(session, profile); }, [session, profile]);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return;
    await loadProfileAndMeta(session.user.id);
  }, [session, loadProfileAndMeta]);

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === activeBranchId) ?? null,
    [branches, activeBranchId],
  );

  const value: AuthContextValue = {
    session,
    user: session?.user ?? null,
    profile,
    roles,
    allRoles,
    modules,
    branches,
    activeBranch,
    setActiveBranchId,
    access,
    hasRole,
    userBranchIds,
    loading,
    accessReady,
    signOut,
    refreshProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

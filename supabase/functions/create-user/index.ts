import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface CreateUserInput {
  full_name: string;
  email: string;
  password: string;
  phone: string;
  roles: string[];
  employment_type: "daily" | "monthly";
  default_branch_id?: string | null;
}

interface ResultRow {
  full_name: string;
  email: string;
  success: boolean;
  error?: string;
  userId?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Verify caller has full access to user_management
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: accessLevel, error: accessError } = await userClient.rpc(
      "get_module_access",
      { p_module_key: "user_management" },
    );

    if (accessError || accessLevel !== "full") {
      return new Response(
        JSON.stringify({ error: "Not authorized to create users" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { users } = await req.json() as { users: CreateUserInput[] };

    if (!users || !Array.isArray(users) || users.length === 0) {
      return new Response(
        JSON.stringify({ error: "No users provided" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Service role client — bypasses RLS
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const results: ResultRow[] = [];

    for (const user of users) {
      try {
        // 1. Create auth user (trigger auto-creates profile row)
        const { data, error } = await adminClient.auth.admin.createUser({
          email: user.email,
          password: user.password,
          user_metadata: { full_name: user.full_name, phone: user.phone || "" },
          email_confirm: true,
        });

        if (error) throw error;

        const userId = data.user?.id;
        if (!userId) throw new Error("Failed to create user: no user ID returned");

        // 2. Assign roles
        if (user.roles && user.roles.length > 0) {
          const { data: roleRows } = await adminClient
            .from("roles")
            .select("id")
            .in("key", user.roles);

          if (roleRows && roleRows.length > 0) {
            await adminClient.from("user_roles").upsert(
              roleRows.map((r: { id: string }) => ({
                user_id: userId,
                role_id: r.id,
              })),
              { onConflict: "user_id,role_id" },
            );
          }
        }

        // 3. Update profile (status, phone, employment_type, branch)
        const profileUpdate: Record<string, unknown> = {
          status: "active",
          employment_type: user.employment_type || "monthly",
        };
        if (user.phone) profileUpdate.phone = user.phone;
        if (user.default_branch_id) profileUpdate.default_branch_id = user.default_branch_id;

        await adminClient.from("profiles").update(profileUpdate).eq("id", userId);

        results.push({
          full_name: user.full_name,
          email: user.email,
          success: true,
          userId,
        });
      } catch (e) {
        results.push({
          full_name: user.full_name,
          email: user.email,
          success: false,
          error: e instanceof Error ? e.message : "Unknown error",
        });
      }
    }

    return new Response(
      JSON.stringify({ results }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

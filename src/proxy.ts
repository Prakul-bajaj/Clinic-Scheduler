import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

/**
 * Session refresh + role-based redirects.
 * This is a UX convenience only. Every page, Server Action and Route Handler
 * re-authenticates and re-checks the role itself (see lib/auth.ts and lib/actions.ts).
 */
const HOME = { front_desk: "/frontdesk/dashboard", provider: "/provider/dashboard" } as const;

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const redirect = (path: string) => {
    const res = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  const { data } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");

  if (!data.user) {
    return path === "/login" || isApi ? response : redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return path === "/login" ? response : redirect("/login");
  }

  if (isApi) return response;
  const home = HOME[profile.role];
  if (path === "/" || path === "/login") return redirect(home);
  if (path.startsWith("/frontdesk") && profile.role !== "front_desk") return redirect(home);
  if (path.startsWith("/provider") && profile.role !== "provider") return redirect(home);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};

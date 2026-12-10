import { redirect } from "next/navigation";
import { getSessionUser, HOME } from "@/lib/auth";

export default async function Index() {
  const user = await getSessionUser();
  redirect(user ? HOME[user.role] : "/login");
}

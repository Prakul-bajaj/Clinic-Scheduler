import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto mt-24 max-w-md p-6 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This page does not exist, or you do not have access to it.
      </p>
      <Button asChild className="mt-5"><Link href="/">Go to my dashboard</Link></Button>
    </div>
  );
}

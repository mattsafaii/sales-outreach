import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/client/components/AppShell";

const LINKS = [
  { to: "/contacts", label: "Contacts" },
  { to: "/companies", label: "Companies" },
  { to: "/lists", label: "Lists" },
  { to: "/sequences", label: "Sequences" },
  { to: "/tasks", label: "Tasks" },
  { to: "/meetings", label: "Meetings" },
] as const;

/** The member pages' frame: the shell with the app's sections. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <AppShell
      nav={
        <nav className="flex items-center gap-3 text-sm">
          {LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
              activeProps={{ className: "text-foreground font-medium" }}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      }
    >
      {children}
    </AppShell>
  );
}

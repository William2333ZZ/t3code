import { createFileRoute, redirect } from "@tanstack/react-router";

// Documents live inside each project now; the list of projects is where to pick one.
export const Route = createFileRoute("/c/docs/")({
  beforeLoad: () => {
    throw redirect({ to: "/c/projects" });
  },
});

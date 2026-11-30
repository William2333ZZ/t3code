import { createFileRoute, redirect } from "@tanstack/react-router";

// A project's documents are a tab of the project; older links land there.
export const Route = createFileRoute("/c/docs/$environmentId/$projectId")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/c/$environmentId/$projectId", params, search: { view: "docs" } });
  },
});

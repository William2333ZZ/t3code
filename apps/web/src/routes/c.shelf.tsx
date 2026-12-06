import { createFileRoute } from "@tanstack/react-router";

import { FaceShelfPage } from "../customer/FaceShelfPage";

export const Route = createFileRoute("/c/shelf")({
  component: FaceShelfPage,
});

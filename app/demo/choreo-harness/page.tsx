import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ChoreoHarnessClient from "./ChoreoHarnessClient";

export const metadata: Metadata = {
  title: "3D Choreography Move Harness — Open Backstage",
  description:
    "Lightweight in-memory JSON move sandbox for tuning 3D procedural choreography weight distribution, stance-foot locking, and grounded walk cycles.",
};

export default function ChoreoHarnessPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_DEMO_HARNESSES !== "true"
  ) {
    notFound();
  }
  return <ChoreoHarnessClient />;
}

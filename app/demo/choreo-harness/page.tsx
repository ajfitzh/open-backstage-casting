import type { Metadata } from "next";
import ChoreoHarnessClient from "./ChoreoHarnessClient";

export const metadata: Metadata = {
  title: "3D Choreography Move Harness — Open Backstage",
  description:
    "Lightweight in-memory JSON move sandbox for tuning 3D procedural choreography weight distribution, stance-foot locking, and grounded walk cycles.",
};

export default function ChoreoHarnessPage() {
  return <ChoreoHarnessClient />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ThreeJollyPigeonsDemoClient from "./ThreeJollyPigeonsDemoClient";

export const metadata: Metadata = {
  title: "The Three Jolly Pigeons — 3D Choreography Demo | Open Backstage",
  description:
    "Interactive full-song 3D stage choreography and synced 120 BPM MusicXML demo for She Stoops to Conquer (Act I, Scene 2).",
};

export default function ThreeJollyPigeonsPublicDemoPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_DEMO_HARNESSES !== "true"
  ) {
    notFound();
  }
  return <ThreeJollyPigeonsDemoClient />;
}

import type { ThreeElements } from "@react-three/fiber";

/**
 * Bridges @react-three/fiber v8's ThreeElements (declared on global JSX.IntrinsicElements)
 * into @types/react v19's module-scoped `React.JSX.IntrinsicElements`.
 *
 * Next.js 14 App Router bundles React 18.3.0-canary at runtime (`next/dist/compiled/react`),
 * which requires @react-three/fiber v8 + @react-three/drei v9 (`react-reconciler` 0.27.x).
 */
declare module "react" {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

"use client";

import React, { createContext, useContext, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from '@/app/lib/simulation-cookies';

interface SimulationContextType {
  // The "Effective" roles (Simulated if active, otherwise Real)
  role: string;
  productionRole: string | null;
  
  // Controls
  isSimulating: boolean;
  simulate: (global: string | null, prod: string | null) => void;
  reset: () => void;
}

const SimulationContext = createContext<SimulationContextType | null>(null);

function writeSimulationCookie(name: string, value: string | null) {
  if (typeof document === 'undefined') return;
  if (value && value.trim()) {
    document.cookie = `${name}=${encodeURIComponent(value.trim())}; path=/; max-age=28800; samesite=lax`;
  } else {
    document.cookie = `${name}=; path=/; max-age=0; samesite=lax`;
  }
}

export function SimulationProvider({ 
  children, 
  realGlobalRole, 
  realProductionRole,
  initialSimGlobalRole = null,
  initialSimProdRole = null,
}: { 
  children: React.ReactNode;
  realGlobalRole: string;
  realProductionRole: string | null;
  initialSimGlobalRole?: string | null;
  initialSimProdRole?: string | null;
}) {
  const router = useRouter();
  const [simGlobal, setSimGlobal] = useState<string | null>(initialSimGlobalRole);
  const [simProd, setSimProd] = useState<string | null>(initialSimProdRole);

  // LOGIC: Use Sim if it exists, otherwise use Real
  const effectiveGlobal = simGlobal || realGlobalRole;
  const effectiveProd =
    simProd !== null
      ? simProd === 'None'
        ? null
        : simProd
      : simGlobal
      ? null
      : realProductionRole;

  const simulate = (global: string | null, prod: string | null) => {
    const nextGlobal = global && global.trim() ? global.trim() : null;
    const nextProd = prod && prod.trim() ? prod.trim() : null;
    setSimGlobal(nextGlobal);
    setSimProd(nextProd);
    writeSimulationCookie(SIM_GLOBAL_ROLE_COOKIE, nextGlobal);
    writeSimulationCookie(SIM_PROD_ROLE_COOKIE, nextProd);
    router.refresh();
  };

  const reset = () => {
    setSimGlobal(null);
    setSimProd(null);
    writeSimulationCookie(SIM_GLOBAL_ROLE_COOKIE, null);
    writeSimulationCookie(SIM_PROD_ROLE_COOKIE, null);
    router.refresh();
  };

  return (
    <SimulationContext.Provider value={{
      role: effectiveGlobal,
      productionRole: effectiveProd,
      isSimulating: !!(simGlobal || simProd),
      simulate,
      reset
    }}>
      {children}
    </SimulationContext.Provider>
  );
}

export function useSimulation() {
  const context = useContext(SimulationContext);
  if (!context) throw new Error("useSimulation must be used within a SimulationProvider");
  return context;
}

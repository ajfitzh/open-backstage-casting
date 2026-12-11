"use client";
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getAuditionees, submitAudition } from './baserow';
import { toast } from '@/app/components/ToastProvider';

// 1. Define the shape of our data to kill the "redlines"
export interface Performer {
  id: number;
  name: string;
  age: number | string;
  height: string;
  dob: string;
  headshotUrl: string | null;
  tenure: string;
  conflicts: string;
  pastRoles: string[];
}

export interface AuditionAssessment {
  vocal?: number;
  acting?: number;
  dance?: number;
  presence?: number;
  notes?: string;
}

interface AuditioneeSource {
  id: number;
  "Full Name"?: string;
  Age?: number | string;
  "Height (Feet)"?: string;
  "Date of Birth"?: string;
  Headshot?: Array<{ url?: string }> | null;
  Status?: string | { value?: string } | null;
  "Rehearsal Conflicts"?: string;
  "Cast/Crew Assignments"?: Array<{ value?: string }> | null;
}

interface CastingContextType {
  performers: Performer[];
  grades: Record<number, AuditionAssessment>;
  loading: boolean;
  saveAssessment: (
    performerId: number,
    productionId: number,
    newGrades: AuditionAssessment
  ) => Promise<void>;
  refreshData: () => Promise<void>;
}

const CastingContext = createContext<CastingContextType | null>(null);

export function CastingProvider({ children, tenant = 'cytfred' }: { children: React.ReactNode; tenant?: string }) {
  const [performers, setPerformers] = useState<Performer[]>([]);
  const [grades, setGrades] = useState<Record<number, AuditionAssessment>>({});
  const [loading, setLoading] = useState(true);

  const mapPerformers = useCallback((data: AuditioneeSource[]): Performer[] => {
    return data.map((row) => ({
      id: row.id,
      // Match these exactly to your Baserow field names
      name: row["Full Name"] || "Unnamed Performer",
      age: row["Age"] || "N/A",
      height: row["Height (Feet)"] || "-",
      dob: row["Date of Birth"] || "",
      headshotUrl: row["Headshot"]?.[0]?.url || null,
      // Status is often a single-select in Baserow, which returns an object
      tenure:
        (typeof row["Status"] === "object" ? row["Status"]?.value : row["Status"]) || "Student",
      conflicts: row["Rehearsal Conflicts"] || "No known conflicts",
      pastRoles: (row["Cast/Crew Assignments"] || []).flatMap((assignment) =>
        assignment.value ? [assignment.value] : []
      ),
    }));
  }, []);

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAuditionees(tenant);
      setPerformers(mapPerformers(data));
    } catch (e) {
      console.error("Baserow Sync Error:", e);
    } finally {
      setLoading(false);
    }
  }, [tenant, mapPerformers]);

  useEffect(() => {
    let cancelled = false;
    getAuditionees(tenant)
      .then((data) => {
        if (!cancelled) setPerformers(mapPerformers(data));
      })
      .catch((e) => {
        console.error("Baserow Sync Error:", e);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tenant, mapPerformers]);

  // 3. The new "Save" logic that creates a record in the Auditions (630) table
  const saveAssessment = async (
    performerId: number,
    productionId: number,
    newGrades: AuditionAssessment
  ) => {
    // Optimistic Update: Show the score in the UI immediately
    setGrades(prev => ({
      ...prev,
      [performerId]: newGrades
    }));

    try {
      // POSTs a new row to the Auditions table
      await submitAudition(tenant, performerId, productionId, newGrades);
      console.log(`Audition record created for performer ${performerId}`);
    } catch (e) {
      console.error("Failed to save audition record:", e);
      toast.error("Error saving audition record. Please try again.");
    }
  };

  return (
    <CastingContext.Provider value={{ 
      performers, 
      grades, 
      saveAssessment, 
      loading, 
      refreshData 
    }}>
      {children}
    </CastingContext.Provider>
  );
}

export const useCasting = () => {
  const context = useContext(CastingContext);
  if (!context) {
    throw new Error("useCasting must be used within a CastingProvider");
  }
  return context;
};